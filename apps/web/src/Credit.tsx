/**
 * The address of the code, from the build setting `SOURCE_URL`. Null without it, and then no link
 * shows.
 */
declare const __SOURCE_URL__: string | null;

export function Credit({ source = __SOURCE_URL__ }: { source?: string | null }) {
  return (
    <p className="credit">
      Built by Shubham Pawar.
      {source && (
        <>
          {' '}
          <a href={source} target="_blank" rel="noreferrer">
            Source code
          </a>
        </>
      )}
    </p>
  );
}
