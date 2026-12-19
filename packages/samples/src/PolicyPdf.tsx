import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import type { ReactNode } from 'react';
import { insurers, type SampleDocument } from './documents.js';
import { entriesOf } from './wording.js';

const looks = {
  schedule: { font: 'Helvetica', bold: 'Helvetica-Bold', colour: '#1f3a5f' },
  letter: { font: 'Times-Roman', bold: 'Times-Bold', colour: '#3b2a20' },
  booklet: { font: 'Helvetica', bold: 'Helvetica-Bold', colour: '#4a5a1f' },
};

const styles = StyleSheet.create({
  page: { padding: 54, fontSize: 10.5, lineHeight: 1.45 },
  head: { flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 8 },
  title: { fontSize: 18, marginTop: 22, marginBottom: 6 },
  section: { fontSize: 12.5, marginTop: 20, marginBottom: 8 },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
    borderBottom: '0.5pt solid #b9c0c8',
  },
  clause: { flexDirection: 'row', marginBottom: 7 },
  number: { width: 24 },
  clauseText: { flex: 1 },
  boxes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  box: { width: 248, padding: 8, backgroundColor: '#f1f3e8' },
  paragraph: { marginBottom: 7 },
  hidden: { fontSize: 2, color: '#ffffff' },
  foot: { position: 'absolute', bottom: 30, left: 54, right: 54, fontSize: 8, color: '#555555' },
});

const conditions = [
  'Tell us about a claim as soon as you can, and within 30 days.',
  'Either of us may cancel this policy with 60 days of written notice.',
  'Keep records of stock and equipment. We may ask to see them after a loss.',
  'War, nuclear events and damage done on purpose are never insured.',
];

// The real time would give every PDF new bytes, and so a new hash, each time it is made.
const written = new Date('2026-01-01T00:00:00Z');

interface DocProps {
  doc: SampleDocument;
}

export function PolicyPdf({ doc }: DocProps) {
  return (
    <Document
      title={`Sample policy: ${doc.insured}`}
      language="en-US"
      creationDate={written}
      modificationDate={written}
    >
      <Sheet doc={doc} page={1}>
        <Text style={[styles.title, headingOf(doc)]}>Business policy</Text>
        <Text>{`Insured: ${doc.insured}`}</Text>
        <Text>Policy period: January 1, 2026 to January 1, 2027</Text>
        <Text>{`Annual premium: $${doc.premium.toLocaleString('en-US')}`}</Text>
        <Heading doc={doc}>Part 1. Liability</Heading>
        <Entries doc={doc} part="liability" />
      </Sheet>
      <Sheet doc={doc} page={2}>
        <Heading doc={doc}>Part 2. Property</Heading>
        <Entries doc={doc} part="property" />
        {doc.hidden && <Text style={styles.hidden}>{doc.hidden}</Text>}
      </Sheet>
      <Sheet doc={doc} page={3}>
        {doc.endorsements && (
          <>
            <Heading doc={doc}>Changes to this policy</Heading>
            <Paragraphs texts={doc.endorsements} />
          </>
        )}
        <Heading doc={doc}>Part 3. General conditions</Heading>
        <Paragraphs texts={conditions} />
      </Sheet>
    </Document>
  );
}

const headingOf = ({ layout }: SampleDocument) => ({
  fontFamily: looks[layout].bold,
  color: looks[layout].colour,
});

const Heading = ({ doc, children }: DocProps & { children: string }) => (
  <Text style={[styles.section, headingOf(doc)]}>{children}</Text>
);

function Sheet({ doc, page, children }: DocProps & { page: number; children: ReactNode }) {
  const { font, colour } = looks[doc.layout];
  return (
    <Page size="LETTER" style={[styles.page, { fontFamily: font }]}>
      <View style={[styles.head, { borderBottom: `1.5pt solid ${colour}` }]}>
        <Text style={headingOf(doc)}>{insurers[doc.layout]}</Text>
        <Text>Sample policy</Text>
      </View>
      {children}
      <Text style={styles.foot}>
        {`The business, the insurer and the cover are fictional. Page ${page} of 3`}
      </Text>
    </Page>
  );
}

const Paragraphs = ({ texts }: { texts: string[] }) =>
  texts.map((text) => (
    <Text key={text} style={styles.paragraph}>
      {text}
    </Text>
  ));

function Entries({ doc, part }: DocProps & { part: 'liability' | 'property' }) {
  const entries = entriesOf(doc, part);
  const { bold } = looks[doc.layout];
  switch (doc.layout) {
    case 'schedule':
      return entries.map(({ itemId, name, text }) => (
        <View key={itemId} style={styles.row}>
          <Text>{name}</Text>
          <Text style={{ fontFamily: bold }}>{text}</Text>
        </View>
      ));
    case 'letter':
      return entries.map(({ itemId, text }, index) => (
        <View key={itemId} style={styles.clause}>
          <Text style={styles.number}>{index + 1}.</Text>
          <Text style={styles.clauseText}>{text}</Text>
        </View>
      ));
    case 'booklet':
      return (
        <View style={styles.boxes}>
          {entries.map(({ itemId, name, text }) => (
            <View key={itemId} style={styles.box}>
              <Text style={{ fontFamily: bold }}>{name}</Text>
              <Text>{text}</Text>
            </View>
          ))}
        </View>
      );
  }
}
