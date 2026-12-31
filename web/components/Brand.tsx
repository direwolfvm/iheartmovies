export function Brand() {
  return (
    <h1 className="brand" aria-label="I heart Movies">
      <span aria-hidden="true">I</span>
      <svg className="heart" viewBox="0 0 32 30" aria-hidden="true">
        <path d="M16 28.5C5.5 20.6 1.5 15.2 1.5 9.6 1.5 5 5 1.5 9.3 1.5c2.7 0 5.2 1.4 6.7 3.7 1.5-2.3 4-3.7 6.7-3.7 4.3 0 7.8 3.5 7.8 8.1 0 5.6-4 11-14.5 18.9z" />
      </svg>
      <span className="brand-word" aria-hidden="true">
        {"Movies".split("").map((ch, i) => (
          <span key={i}>{ch}</span>
        ))}
      </span>
    </h1>
  );
}
