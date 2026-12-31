"""One-time, idempotent Google Cloud setup for I Heart Movies. Never prints secret values.

Creates, only if missing: the runtime service account, the Firestore database (with
deny-all client rules), an Identity Platform tenant (email + password sign-in), a client
API key limited to the sign-in APIs, and the IHEARTMOVIES_TMDB_READ_TOKEN secret (read
from the TMDB_READ_TOKEN environment variable). Then writes the public settings to
deploy-env.yaml.

Run from web/. Without --apply it only reports what exists and what it would create.

    set -a; source ~/Github-local/_shared/personal.env; set +a
    python3 scripts/provision.py            # report only
    python3 scripts/provision.py --apply    # create what is missing
"""
import json, os, subprocess, sys, urllib.request, urllib.error

APPLY = '--apply' in sys.argv
PROJECT = 'permitting-ai-helper'
REGION = 'us-east4'
DATABASE = 'iheartmovies'
RUNTIME = 'iheartmovies-runtime'
TENANT_NAME = 'iheartmovies'
KEY_NAME = 'I Heart Movies client key'
SECRET = 'IHEARTMOVIES_TMDB_READ_TOKEN'
ACCOUNT = f'{RUNTIME}@{PROJECT}.iam.gserviceaccount.com'
MEMBER = 'serviceAccount:' + ACCOUNT


def gcloud(*args, input=None, check=True):
    p = subprocess.run(['gcloud', *args, '--project=' + PROJECT, '--quiet'], input=input, capture_output=True, text=True)
    if check and p.returncode:
        sys.exit(f'gcloud {" ".join(args[:3])} failed: {p.stderr.strip()[:400]}')
    return p


def exists(*args):
    return gcloud(*args, check=False).returncode == 0


token = gcloud('auth', 'print-access-token').stdout.strip()


def call(url, method='GET', data=None):
    request = urllib.request.Request(
        url, method=method, data=json.dumps(data).encode() if data is not None else None,
        headers={'Authorization': 'Bearer ' + token, 'x-goog-user-project': PROJECT, 'Content-Type': 'application/json'})
    return json.load(urllib.request.urlopen(request))


def step(found, label, create):
    """Reports one resource, creating it when missing and --apply was given. Returns True if it exists afterwards."""
    if found:
        print('ok       ', label)
        return True
    if not APPLY:
        print('WOULD ADD', label)
        return False
    create()
    print('created  ', label)
    return True


# 1. Runtime service account.
have_account = step(exists('iam', 'service-accounts', 'describe', ACCOUNT), 'service account ' + ACCOUNT,
                    lambda: gcloud('iam', 'service-accounts', 'create', RUNTIME, '--display-name=I Heart Movies runtime'))

# 2. Firestore database, with access for the runtime account limited to it.
have_database = step(exists('firestore', 'databases', 'describe', '--database=' + DATABASE), 'Firestore database ' + DATABASE,
                     lambda: gcloud('firestore', 'databases', 'create', '--database=' + DATABASE,
                                    '--location=' + REGION, '--type=firestore-native'))
policy = json.loads(gcloud('projects', 'get-iam-policy', PROJECT, '--format=json').stdout)
bound = any(b.get('role') == 'roles/datastore.user' and MEMBER in b.get('members', [])
            and DATABASE in b.get('condition', {}).get('expression', '') for b in policy.get('bindings', []))
step(bound, f'runtime account may use only the {DATABASE} database',
     lambda: gcloud('projects', 'add-iam-policy-binding', PROJECT, '--member=' + MEMBER, '--role=roles/datastore.user',
                    f'--condition=expression=resource.name=="projects/{PROJECT}/databases/{DATABASE}",title=iheartmovies-database'))

# 3. Deny-all rules for direct client access to that database only.
rules_base = 'https://firebaserules.googleapis.com/v1/projects/' + PROJECT
release_name = f'projects/{PROJECT}/releases/cloud.firestore/{DATABASE}'


def has_release():
    try:
        call('https://firebaserules.googleapis.com/v1/' + release_name)
        return True
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return False
        raise


def publish_rules():
    ruleset = call(rules_base + '/rulesets', 'POST',
                   {'source': {'files': [{'name': 'firestore.rules', 'content': open('firestore.rules').read()}]}})
    call(rules_base + '/releases', 'POST', {'name': release_name, 'rulesetName': ruleset['name']})


if have_database or APPLY:
    step(has_release(), 'deny-all client rules on ' + DATABASE, publish_rules)
else:
    print('WOULD ADD deny-all client rules on ' + DATABASE)

# 4. Identity Platform tenant: its own, so accounts here grant nothing in other apps.
tenants_url = f'https://identitytoolkit.googleapis.com/v2/projects/{PROJECT}/tenants'
tenant = next((t for t in call(tenants_url).get('tenants', []) if t.get('displayName') == TENANT_NAME), None)


def create_tenant():
    global tenant
    tenant = call(tenants_url, 'POST', {'displayName': TENANT_NAME, 'allowPasswordSignup': True, 'enableEmailLinkSignin': False})


step(tenant is not None, 'sign-in tenant ' + TENANT_NAME, create_tenant)
tenant_id = tenant['name'].split('/')[-1] if tenant else None
if tenant:
    # Sign-in answers the same way whether or not an email has an account.
    step(bool(tenant.get('emailPrivacyConfig', {}).get('enableImprovedEmailPrivacy')), 'email-enumeration protection on the tenant',
         lambda: call(f'{tenants_url}/{tenant_id}?updateMask=emailPrivacyConfig', 'PATCH',
                      {'emailPrivacyConfig': {'enableImprovedEmailPrivacy': True}}))
    # The runtime account may read this tenant's accounts (needed to check for revoked sessions).
    policy_url = f'{tenants_url}/{tenant_id}'
    tenant_policy = call(policy_url + ':getIamPolicy', 'POST', {'options': {'requestedPolicyVersion': 3}})
    bindings = tenant_policy.setdefault('bindings', [])
    viewer = next((b for b in bindings if b['role'] == 'roles/identityplatform.viewer' and 'condition' not in b), None)

    def grant_viewer():
        target = viewer
        if target is None:
            target = {'role': 'roles/identityplatform.viewer', 'members': []}
            bindings.append(target)
        target['members'].append(MEMBER)
        call(policy_url + ':setIamPolicy', 'POST', {'policy': tenant_policy})

    if have_account:
        step(viewer is not None and MEMBER in viewer['members'], 'runtime account may read this tenant only', grant_viewer)

# 5. Client API key, usable only for the sign-in APIs. It is public by design (it ships in the apps).
def find_key():
    keys = json.loads(gcloud('services', 'api-keys', 'list', '--format=json').stdout or '[]')
    return next((k for k in keys if k.get('displayName') == KEY_NAME), None)


key = find_key()


def create_key():
    global key
    gcloud('services', 'api-keys', 'create', '--display-name=' + KEY_NAME,
           '--api-target=service=identitytoolkit.googleapis.com', '--api-target=service=securetoken.googleapis.com')
    key = find_key()


step(key is not None, 'client API key limited to the sign-in APIs', create_key)

# 6. TMDB read token in Secret Manager.
def create_secret():
    value = os.environ.get('TMDB_READ_TOKEN', '')
    if not value:
        sys.exit(f'SECRET_SETUP_REQUIRED: set TMDB_READ_TOKEN (see the docstring) and rerun to create {SECRET}.')
    gcloud('secrets', 'create', SECRET, '--replication-policy=automatic', '--data-file=-', input=value)


have_secret = step(exists('secrets', 'describe', SECRET), 'secret ' + SECRET, create_secret)
if have_secret and have_account:
    secret_policy = json.loads(gcloud('secrets', 'get-iam-policy', SECRET, '--format=json').stdout or '{}')
    reads = any(b.get('role') == 'roles/secretmanager.secretAccessor' and MEMBER in b.get('members', [])
                for b in secret_policy.get('bindings', []))
    step(reads, 'runtime account may read that secret only',
         lambda: gcloud('secrets', 'add-iam-policy-binding', SECRET, '--member=' + MEMBER, '--role=roles/secretmanager.secretAccessor'))

# 7. Public settings for Cloud Run. Nothing private is written to the repository.
if tenant and key:
    api_key = gcloud('services', 'api-keys', 'get-key-string', key['name'], '--format=value(keyString)').stdout.strip()
    env = {'GOOGLE_CLOUD_PROJECT': PROJECT, 'FIRESTORE_DATABASE': DATABASE, 'FIREBASE_TENANT_ID': tenant_id,
           'FIREBASE_API_KEY': api_key}
    with open('deploy-env.yaml', 'w') as f:
        f.write('\n'.join(k + ': ' + json.dumps(v) for k, v in env.items()) + '\n')
    print('Wrote deploy-env.yaml. Next: gcloud builds submit --config cloudbuild.yaml --project ' + PROJECT)
elif not APPLY:
    print('Nothing was changed. Rerun with --apply to create what is missing.')
