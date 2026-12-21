import { Font, renderToBuffer } from '@react-pdf/renderer';

import type { SampleDocument } from './documents.js';
import { PolicyPdf } from './PolicyPdf.js';

// A word split over two lines would no longer match a quote.
Font.registerHyphenationCallback((word) => [word]);

/** The same document always gives the same bytes. */
export const renderSample = (doc: SampleDocument) => renderToBuffer(<PolicyPdf doc={doc} />);
