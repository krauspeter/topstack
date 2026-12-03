/**
 * W20 als Würfelform (Design „Spielbrett“, ADR-0024): Sechseck mit Dreiecksfläche und Kanten,
 * die Zahl in Big Shoulders. Farben kommen aus CSS (`.d20`), auch auf hellen Spielerflächen.
 */
export function D20({ value, testId }: { value: number | string | null | undefined; testId?: string }) {
  return (
    <>
      <svg className="d20" viewBox="0 0 180 200" aria-hidden="true">
        <polygon className="d20-face" points="90,4 172,52 172,148 90,196 8,148 8,52" />
        <polygon className="d20-inner" points="90,42 150,140 30,140" />
        <path className="d20-edges" d="M90 4V42M172 52 90 42M8 52l82-10M172 148l-22-8M8 148l22-8M90 196l60-56M90 196 30 140" />
      </svg>
      <span className="d20-value" data-testid={testId}>
        {value ?? 'W20'}
      </span>
    </>
  );
}
