import type { CarrierName, FormQuestion } from '@parity/contracts';

/** Why there is one form: the carriers' own forms end to end, above this shorter one. */
export function OneForm({
  carriers,
  questions,
}: {
  carriers: readonly CarrierName[];
  questions: readonly FormQuestion[];
}) {
  const forms = carriers.map(({ id, name }) => ({
    id,
    name,
    count: questions.filter(({ neededBy }) => neededBy.includes(id)).length,
  }));
  const total = forms.reduce((sum, { count }) => sum + count, 0);
  return (
    <figure className="one-form">
      <figcaption>
        <strong>
          {questions.length} questions instead of {total}
        </strong>
        <p>The carriers ask for many of the same facts. You enter each one once.</p>
      </figcaption>
      <div className="one-form-bar" aria-hidden>
        {forms.map(({ id, count }) => (
          <span key={id} className="one-form-part" style={{ flexGrow: count }} />
        ))}
      </div>
      <ul className="one-form-names">
        {forms.map(({ id, name, count }) => (
          <li key={id}>
            {name} {count}
          </li>
        ))}
      </ul>
      <div
        className="one-form-bar one-form-ours"
        style={{ width: `${(questions.length / Math.max(total, 1)) * 100}%` }}
        aria-hidden
      >
        <span className="one-form-part" style={{ flexGrow: 1 }} />
      </div>
      <p className="one-form-names">This form {questions.length}</p>
    </figure>
  );
}
