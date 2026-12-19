import { UploadOutlined } from '@ant-design/icons';
import { pdfLimits } from '@parity/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button } from 'antd';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { addPolicy, getSamples, messageOf } from '../api';
import { PageLoading } from '../PageStates';
import { PageTitle } from '../PageTitle';
import { useOneAtATime } from '../useOneAtATime';

/** The sample that the README and the start page tell about. */
const FIRST_SAMPLE = 'juniper-street-bakery';

export function NewPolicyPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const samples = useQuery({ queryKey: ['samples'], queryFn: getSamples, staleTime: Infinity });
  const add = useMutation({
    mutationFn: addPolicy,
    onSuccess: (policy) => {
      queryClient.setQueryData(['policy', policy.id], policy);
      return navigate(`/policies/${policy.id}`);
    },
  });
  const runOne = useOneAtATime();
  const open = (source: string | File) => void runOne(() => add.mutateAsync(source));
  const picked = typeof add.variables === 'string' ? add.variables : undefined;

  return (
    <>
      <title>Choose a policy | Parity</title>
      <header className="page-head">
        <PageTitle className="page-title">Choose a policy to read</PageTitle>
        <p className="page-lede">
          Fourteen policies of fictional businesses, in four layouts. Some leave things out, word
          them badly or contradict themselves.
        </p>
      </header>

      <section aria-labelledby="samples">
        <h2 id="samples" className="section-title">
          Sample policies
        </h2>
        {samples.isPending && <PageLoading />}
        {samples.isError && (
          <Alert
            type="error"
            showIcon
            title="The samples did not load"
            description={messageOf(samples.error)}
            action={<Button onClick={() => void samples.refetch()}>Try again</Button>}
          />
        )}
        {samples.data && (
          <ul className="samples">
            {samples.data.samples.map(({ id, insured, insurer, about }) => (
              <li key={id}>
                <div>
                  <h3 id={`${id}-name`}>{insured}</h3>
                  <p className="sample-insurer">{insurer}</p>
                </div>
                <p className="sample-about">{about}</p>
                <div className="sample-actions">
                  <a
                    href={`/api/v1/samples/${id}/pdf`}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Open PDF of ${insured} in a new tab`}
                  >
                    Open PDF
                  </a>
                  <Button
                    id={`${id}-read`}
                    type={id === FIRST_SAMPLE ? 'primary' : 'default'}
                    aria-labelledby={`${id}-read ${id}-name`}
                    loading={add.isPending && picked === id}
                    disabled={add.isPending && picked !== id}
                    onClick={() => {
                      open(id);
                    }}
                  >
                    Read policy
                  </Button>
                </div>
                {add.isError && picked === id && (
                  <p className="field-error sample-error" role="alert">
                    {messageOf(add.error)}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {samples.data && (
        <Upload
          acceptsAnyPdf={samples.data.acceptsAnyPdf}
          busy={add.isPending}
          uploading={add.isPending && !picked}
          error={add.isError && !picked ? messageOf(add.error) : undefined}
          onFile={open}
        />
      )}
      {/* Always on the page, because a screen reader announces only what changes inside it. */}
      <p className="reading" role="status">
        {add.isPending && 'Opening the policy…'}
      </p>
    </>
  );
}

interface UploadProps {
  acceptsAnyPdf: boolean;
  busy: boolean;
  uploading: boolean;
  error: string | undefined;
  onFile: (file: File) => void;
}

function Upload({ acceptsAnyPdf, busy, uploading, error, onFile }: UploadProps) {
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string>();
  const shown = problem ?? error;

  function choose(file: File | undefined) {
    if (!file) return;
    // The API checks this too. Here it saves the wait.
    const tooLarge = file.size > pdfLimits.bytes;
    setProblem(tooLarge ? 'This PDF is larger than 2 MB.' : undefined);
    if (!tooLarge) onFile(file);
  }

  return (
    <section className="upload" aria-labelledby="upload">
      <h2 id="upload" className="section-title">
        Upload a PDF
      </h2>
      <p id="upload-hint">
        {acceptsAnyPdf
          ? 'A PDF with text, up to 2 MB and 15 pages. Scans are not supported. With an API key, the text is sent to OpenRouter and Mistral, so do not upload a real policy.'
          : 'This demo accepts only the sample PDFs above. Reading sends the text to the AI services OpenRouter and Mistral, and a public demo should not receive a real policy.'}
      </p>
      <input
        ref={input}
        className="visually-hidden"
        type="file"
        accept="application/pdf,.pdf"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          choose(event.target.files?.[0]);
          event.target.value = ''; // so that the same file can be chosen again
        }}
      />
      <Button
        icon={<UploadOutlined aria-hidden />}
        loading={uploading}
        disabled={busy && !uploading}
        aria-describedby={shown ? 'upload-error' : 'upload-hint'}
        onClick={() => input.current?.click()}
      >
        Choose a PDF
      </Button>
      {shown && (
        <p id="upload-error" className="field-error" role="alert">
          {shown}
        </p>
      )}
    </section>
  );
}
