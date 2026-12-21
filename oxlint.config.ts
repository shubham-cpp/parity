import cloudflare from '@cloudflare/oxlint-config';
import { configs as deslop } from 'ai-deslop';
import { defineConfig } from 'oxlint';

const tests = [
  '**/*.test.{ts,tsx}',
  'apps/api/test/**',
  'apps/web/e2e/**',
  'apps/web/screenshots/**',
  'apps/web/*.config.ts',
  'apps/web/src/test-setup.ts',
  // Policies, carriers and claims that only tests build.
  'packages/*/src/test-*.ts',
];
/** Command line programs, whose output is what they are for. */
const scripts = ['scripts/**', 'packages/evals/src/**', 'packages/samples/src/**'];

export default defineConfig({
  extends: [cloudflare],
  jsPlugins: ['ai-deslop'],
  // Not `react-perf`: the lists are short, so hand-made memoization is not needed.
  plugins: [
    'eslint',
    'typescript',
    'import',
    'jsx-a11y',
    'node',
    'oxc',
    'promise',
    'react',
    'unicorn',
    'vitest',
  ],
  env: cloudflare.env,
  ignorePatterns: [
    ...cloudflare.ignorePatterns,
    '**/dist/',
    '**/test-results/',
    '**/playwright-report/',
    '**/.vercel/',
    // Drafts and tools of one computer, which are not part of the app.
    '.claude/',
    '.agents/',
    '.hermes/',
    'taste/',
    'design-system/',
  ],
  categories: { correctness: 'error', suspicious: 'error', perf: 'error' },
  options: {
    // `pnpm typecheck` does this.
    typeCheck: false,
  },
  rules: {
    ...deslop.recommended.rules,

    // Both presets contain the same rules. These are the copies.
    'quality/no-array-filter-map': 'off',
    'quality/no-chained-type-assertions': 'off',
    'quality/no-conditional-empty-object-spread': 'off',
    'quality/no-reduce-accumulator-copy': 'off',
    'quality/no-reflect-apply': 'off',
    'quality/no-reflect-get': 'off',
    'quality/no-unknown-returns': 'off',
    'quality/no-unknown-type-aliases': 'off',
    'quality/no-unsafe-dictionary-type': 'off',
    'quality/no-widen-then-assert': 'off',

    // Strict rules that no preset or category above has.
    'typescript/no-confusing-void-expression': 'error',
    'typescript/no-dynamic-delete': 'error',
    'typescript/no-invalid-void-type': 'error',
    'typescript/prefer-reduce-type-parameter': 'error',
    'typescript/prefer-return-this-type': 'error',
    'typescript/related-getter-setter-pairs': 'error',
    'typescript/require-await': 'error',
    'typescript/restrict-plus-operands': 'error',
    'typescript/restrict-template-expressions': ['error', { allowNumber: true }],
    'typescript/unified-signatures': 'error',
    'react/jsx-no-useless-fragment': 'error',
    'react/self-closing-comp': 'error',

    // The style of this code.
    curly: ['error', 'multi-line'],
    'no-nested-ternary': 'error',
    'typescript/array-type': ['error', { default: 'array' }],
    // Money is kept in cents and written as dollars and cents: `1_000_000_00` is $1,000,000.00.
    'unicorn/numeric-separators-style': 'off',
    'import/no-unassigned-import': ['error', { allow: ['**/*.css'] }],
    // Allows `const { left, ...rest } = value` to leave a property out.
    'no-unused-vars': [
      'error',
      { args: 'none', ignoreRestSiblings: true, varsIgnorePattern: '^_' },
    ],
    // MongoDB names its key `_id`, and Vite replaces `__NAME__` constants at build time.
    'no-underscore-dangle': [
      'error',
      { allow: ['_id', '__v', '__EXAMPLE__', '__SOURCE_URL__'], allowInArrayDestructuring: true },
    ],
    // Nest modules are classes whose whole content is the decorator.
    'typescript/no-extraneous-class': ['error', { allowWithDecorator: true }],
    // A region that scrolls has to take the focus, or a keyboard cannot scroll it.
    'jsx-a11y/no-noninteractive-tabindex': ['error', { roles: ['region'], tags: [] }],

    // JSX needs no import, and effects return a cleanup only when there is something to clean.
    'react/react-in-jsx-scope': 'off',
    'typescript/consistent-return': 'off',
    // Roles are used where the element would bring its own look or behaviour.
    'jsx-a11y/prefer-tag-over-role': 'off',
    // The focus moves only to a control that a press of the user has just opened.
    'jsx-a11y/no-autofocus': 'off',
    // A copy is safer than a changed input, and the lists are short.
    'oxc/no-map-spread': 'off',
    // Lookup tables are read with text from a document, which can be any text.
    'deslop/no-known-value-widening': 'off',
    'deslop/prefer-literal-union': 'off',
    // `typeof` here narrows a union the types already know. Input from outside goes through Zod.
    'deslop/no-runtime-typeof': 'off',
    // Zod calls the fields of an object schema its `shape`.
    'deslop/no-shape-in-symbol-names': 'off',
    // pdfkit and axe document their default export as the way to import them.
    'import/no-named-as-default': 'off',
    // An error that was caught, and what Nest hands to a filter, pipe or decorator, can be anything.
    // Input from outside is read with Zod right after.
    'deslop/no-unknown-parameters': 'off',
    // Every assertion needs a `// SAFETY:` comment that says why it holds, which is the review this
    // rule asks for. Some types are built item by item from the catalogue and cannot be written out.
    'typescript/no-unsafe-type-assertion': 'off',
    // An effect may list a value only to run again when it changes, or run after every render when
    // new state can come one render after the reply. `react/exhaustive-deps` still finds a missing one.
    'react/exhaustive-effect-dependencies': 'off',
    '@nkzw/require-use-effect-arguments': 'off',
    // A `.then` at the end of a chain only does something. Nothing reads what it returns.
    'promise/always-return': ['error', { ignoreLastCallback: true }],
  },
  overrides: [
    {
      // Nest reads the classes it injects from the emitted metadata, so they have to be real
      // imports. `verbatimModuleSyntax` already makes the compiler ask for `import type`.
      files: ['apps/api/**'],
      rules: { 'typescript/consistent-type-imports': 'off' },
    },
    {
      // Steps that must come one after the other: each save builds on the revision of the one
      // before, a retry follows a failure, and pages are read in order until there is enough text.
      files: [
        ...scripts,
        ...tests,
        'apps/web/src/agent/drafts.ts',
        'apps/api/src/session/limits.ts',
        'packages/reading/src/reader.ts',
        'packages/reading/src/pdf-worker.ts',
      ],
      rules: { 'no-await-in-loop': 'off' },
    },
    {
      // `instanceof` is how JavaScript tells a class of error or reply apart.
      files: [...tests, 'apps/api/src/database/duplicate-key.ts'],
      rules: { '@nkzw/no-instanceof': 'off' },
    },
    {
      // Where a reply comes in unread: Zod reads it right after, or nothing reads it.
      files: [
        'apps/web/src/request.ts',
        'apps/web/src/useOneAtATime.ts',
        'apps/api/src/offers/snapshot.ts',
        'packages/reading/src/openrouter.ts',
      ],
      rules: { 'deslop/no-unknown-returns': 'off' },
    },
    {
      // Mongoose types a field's options as a class, but is meant to be given plain objects.
      files: ['apps/api/src/database/models.ts'],
      rules: { 'typescript/no-unsafe-class-instance-assignment': 'off' },
    },
    {
      // Renders a PDF once. Its pages, blocks and cells have no ids and never move.
      files: ['packages/samples/src/PolicyPdf.tsx'],
      rules: { 'react/no-array-index-key': 'off' },
    },
    {
      // Node's worker port, which has no origin.
      files: ['packages/reading/src/pdf-worker.ts'],
      rules: { 'unicorn/require-post-message-target-origin': 'off' },
    },
    {
      // Plain JavaScript cannot give `new Map()` its types.
      files: ['**/*.mjs'],
      rules: { 'deslop/no-restricted-syntax': 'off' },
    },
    {
      // Recorded files, fixtures and replies have a known form. A wrong one fails the test.
      files: tests,
      rules: {
        // Some tests check that a press sends nothing, or sends once.
        'deslop/no-call-only-assertions': 'off',
        // A test replaces a worker or a module that would need a real PDF reader or a model.
        'deslop/no-module-mocking': 'off',
        'deslop/no-reflect-get': 'off',
        'deslop/no-object-parameters': 'off',
        'deslop/no-unknown-parameters': 'off',
        'deslop/no-unknown-returns': 'off',
        'deslop/no-unsafe-dictionary-type': 'off',
        'deslop/require-safety-comment-for-type-assertion': 'off',
        'typescript/no-unsafe-type-assertion': 'off',
        'no-console': 'off',
        'no-unsafe-optional-chaining': 'off',
        'unicorn/consistent-function-scoping': 'off',
        // Testing Library's queries and supertest's `expect` fail when what they look for is not there.
        'vitest/expect-expect': [
          'error',
          {
            assertFunctionNames: [
              'expect',
              'expect*',
              '**.expect',
              'getBy*',
              '*.getBy*',
              '*.findBy*',
              'refused',
              'conflict',
              'answerTooLate',
            ],
          },
        ],
        'vitest/no-conditional-expect': 'off',
        // A check in `beforeEach` makes sure the case starts where it should.
        'vitest/no-standalone-expect': ['error', { additionalTestBlockFunctions: ['beforeEach'] }],
        'vitest/require-mock-type-parameters': 'off',
        // The second argument is the message that tells which case failed.
        'vitest/valid-expect': ['error', { maxArgs: 2 }],
      },
    },
    {
      // Playwright tests. `use` is a fixture there, not a hook.
      files: ['apps/web/e2e/**', 'apps/web/screenshots/**'],
      rules: { 'react/rules-of-hooks': 'off' },
    },
    {
      files: scripts,
      rules: { 'no-console': 'off' },
    },
    {
      // These lists and the form listen to the keys and presses of the controls inside them.
      files: [
        'apps/web/src/agent/CarrierCards.tsx',
        'apps/web/src/agent/Item.tsx',
        'apps/web/src/agent/ItemForm.tsx',
        'apps/web/src/agent/Values.tsx',
      ],
      rules: {
        'jsx-a11y/click-events-have-key-events': 'off',
        'jsx-a11y/no-noninteractive-element-interactions': 'off',
      },
    },
  ],
});
