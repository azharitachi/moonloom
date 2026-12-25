import globals from 'globals';
import prettier from 'eslint-config-prettier';
import { configs, plugins } from 'eslint-config-airbnb-extended';

// Lint rules for the whole repo: the Airbnb style guide (via eslint-config-airbnb-extended, the version of it that
// works with ESLint 9), with Prettier in charge of layout. Where this file turns an Airbnb rule off or changes it,
// a comment says why. Anything not mentioned here is exactly as Airbnb sets it.

const ignores = [
  'node_modules/**',
  'web/node_modules/**',
  'web/dist/**',
  'console/ui/dist/**',
  '.wrangler/**',
  '.e2e-state/**',
  'e2e-report/**',
  'customers/**',
  'cloud/**',
  'web/public/**',
  'site/dist/**',
  'site/generated/**',
];

const nodeFiles = ['scripts/**/*.mjs', 'console/server/**/*.mjs', 'tests/**/*.mjs'];
const reactFiles = ['web/src/**/*.{js,jsx}'];

// Every config object from the Airbnb package is limited to the files it is meant for.
const only = (files, list) => list.map((config) => ({ ...config, files }));

// The Airbnb package pins `parserOptions.ecmaVersion` to 2018, which cannot read `?.` or top-level await,
// so the version is set in both places.
const language = {
  ecmaVersion: 2023,
  sourceType: 'module',
  parserOptions: { ecmaVersion: 2023, sourceType: 'module' },
};

// Rules that apply to every file
const shared = {
  // One-letter names (i, e, c, x ...) tell the reader nothing. Object keys are not checked.
  'id-length': ['error', { min: 2, properties: 'never', exceptions: ['_'] }],
  // Deliberate, documented relaxations of Airbnb (each one has a reason):
  camelcase: ['error', { properties: 'never', ignoreDestructuring: true }], // database columns and API fields keep their snake_case names
  'no-plusplus': ['error', { allowForLoopAfterthoughts: true }],
  'no-continue': 'off', // early "continue" keeps loops flat; the alternative is deeper nesting
  'no-await-in-loop': 'off', // writes to D1 are deliberately sequential (one connection, ordered)
  'no-bitwise': 'off', // hashing and flag masks
  'no-underscore-dangle': 'off', // _ prefix marks internal helpers
  'no-param-reassign': ['error', { props: false }],
  'no-return-assign': ['error', 'except-parens'],
  'no-promise-executor-return': ['error', { allowVoid: true }],
  'no-nested-ternary': 'warn', // readability: being cleaned up file by file
  // Airbnb has no `.js` rule that fits ES modules run by Node and Vite: both need the extension written out.
  'import-x/extensions': ['error', 'ignorePackages'],
  // Many folders are a front door (index.js re-exporting named things) on purpose; named exports are searchable.
  'import-x/prefer-default-export': 'off',
  // Node cannot import a bare folder, so a front door is always written out as `folder/index.js`.
  'import-x/no-useless-path-segments': ['error', { noUselessIndex: false }],
  // Helpers are written under the code that uses them, so a reader meets the story first. Functions are
  // hoisted, so this is safe; variables and classes still have to come before use.
  'no-use-before-define': ['error', { functions: false, classes: true, variables: true }],
  // `for (const item of list)` reads better than forEach with a callback. Airbnb bans it only because of old
  // browsers. The other restricted syntax (for-in, labels, with) stays banned.
  'no-restricted-syntax': [
    'error',
    {
      selector: 'ForInStatement',
      message:
        'for..in also walks inherited keys. Use Object.keys, Object.values or Object.entries.',
    },
    { selector: 'LabeledStatement', message: 'Labels make loops hard to follow. Use a function.' },
    { selector: 'WithStatement', message: '`with` is not allowed.' },
  ],
  // Modules are strict by default, so 'use strict' is noise.
  strict: 'off',
  // Unused arguments are fine (they document a callback's shape); unused variables are not.
  'no-unused-vars': [
    'error',
    { args: 'none', ignoreRestSiblings: true, varsIgnorePattern: '^_', caughtErrors: 'none' },
  ],
};

export default [
  { ignores },
  plugins.stylistic,
  plugins.importX,
  ...configs.base.recommended,

  // ---- the store's Worker: runs on Cloudflare, not in Node ----
  {
    files: ['api/**/*.js', 'site/worker.js'],
    languageOptions: { ...language, globals: { ...globals.serviceworker } },
    rules: shared,
  },

  // ---- Node: command-line tools, the Console's server, the tests ----
  plugins.node,
  ...only(nodeFiles, configs.node.recommended),
  {
    files: [...nodeFiles, 'eslint.config.js', 'web/vite.config.js', 'web/vite.console.config.js'],
    languageOptions: { ...language, globals: { ...globals.node, ...globals.browser } },
    rules: {
      ...shared,
      // These are command-line tools and tests: they print, they wait for one thing at a time, and they use
      // the synchronous file calls on purpose (a script has nothing else to do while it waits).
      'no-console': 'off',
      'no-await-in-loop': 'off',
      'n/no-sync': 'off',
      'n/no-process-exit': 'off',
      // The Node version is pinned by the project, not guessed per file.
      'n/no-unsupported-features/node-builtins': 'off',
      'n/no-unsupported-features/es-syntax': 'off',
      'n/no-missing-import': 'off',
      // the build configs import the build tools, which are development dependencies
      'import-x/no-extraneous-dependencies': 'off',
    },
  },

  // ---- the React app ----
  plugins.react,
  plugins.reactA11y,
  plugins.reactHooks,
  ...only(reactFiles, configs.react.recommended),
  {
    files: reactFiles,
    languageOptions: {
      ...language,
      parserOptions: { ...language.parserOptions, ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser },
    },
    settings: { react: { version: 'detect' } },
    rules: {
      ...shared,
      'no-unused-vars': [
        'error',
        {
          args: 'none',
          ignoreRestSiblings: true,
          varsIgnorePattern: '^_|^React$',
          caughtErrors: 'none',
        },
      ],
      // The automatic JSX transform (Vite) means React need not be imported to write JSX.
      'react/react-in-jsx-scope': 'off',
      'react/jsx-uses-react': 'off',
      // Airbnb wants PropTypes on every component. This app does not use them (and React 19 stops checking
      // them), so it is off rather than hundreds of declarations nobody reads.
      'react/prop-types': 'off',
      // `.jsx` files are the only place JSX lives.
      'react/jsx-filename-extension': ['error', { extensions: ['.jsx'] }],
      // Spreading props is how the shared inputs pass through plain HTML attributes (type, name, onChange...).
      'react/jsx-props-no-spreading': 'off',
      // Default values are written as default parameters, which is the current way.
      'react/require-default-props': 'off',
      // The newer React Compiler rules would flag long-standing, working patterns. The two classic ones stay.
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/static-components': 'off',
      'react-hooks/purity': 'off',
      'react-hooks/refs': 'off',
      'react-hooks/immutability': 'off',
      'react-hooks/preserve-manual-memoization': 'off',
      'react-hooks/use-memo': 'off',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },

  // ---- the three-way split: storefront / admin (back office) / shared ----
  // Storefront and admin may both use shared code. Neither may reach into the other.
  {
    files: ['api/**/*.js', 'web/src/**/*.{js,jsx}'],
    rules: {
      'import-x/no-restricted-paths': [
        'error',
        {
          zones: ['api', 'web/src'].flatMap((base) => [
            {
              target: `./${base}/storefront`,
              from: `./${base}/admin`,
              message:
                'Storefront code must not import back-office code. Move the shared piece to shared/.',
            },
            {
              target: `./${base}/admin`,
              from: `./${base}/storefront`,
              message:
                'Back-office code must not import storefront code. Move the shared piece to shared/.',
            },
            {
              target: `./${base}/shared`,
              from: [`./${base}/storefront`, `./${base}/admin`],
              message: 'Shared code must not depend on storefront or admin code.',
            },
          ]),
        },
      ],
    },
  },

  // ---- cleanup backlog ----
  // Airbnb rules that still have violations. They are warnings so they stay visible without blocking work;
  // each is being fixed file by file. New code should not add to them.
  {
    files: [
      'api/**/*.js',
      'web/src/**/*.{js,jsx}',
      'console/**/*.{js,mjs}',
      'scripts/**/*.mjs',
      'tests/**/*.mjs',
    ],
    rules: {
      'no-empty-function': 'warn',
      'no-shadow': 'warn',
      'no-use-before-define': 'warn',
      'no-unused-expressions': 'warn',
      camelcase: 'warn',
      'no-plusplus': 'warn',
      'no-param-reassign': 'warn',
      'prefer-const': 'warn',
      'no-promise-executor-return': 'warn',
      'default-param-last': 'warn',
      'consistent-return': 'warn',
      'import-x/no-cycle': 'warn',
      'max-classes-per-file': 'warn',
      'no-sequences': 'warn',
      'no-cond-assign': 'warn',
      'no-multi-assign': 'warn',
      'no-loop-func': 'warn',
      'import-x/no-extraneous-dependencies': 'warn',
      'no-restricted-globals': 'warn',
      'no-restricted-syntax': 'warn',
      'no-labels': 'warn',
      'prefer-destructuring': 'warn',
      'import-x/no-relative-packages': 'warn',
      'import-x/no-duplicates': 'warn',
      'no-script-url': 'warn',
      'no-void': 'warn',
      'import-x/first': 'warn',
      'no-self-compare': 'warn',
      'no-lone-blocks': 'warn',
      'import-x/no-named-as-default-member': 'warn',
      'guard-for-in': 'warn',
      'react/button-has-type': 'warn',
      'jsx-a11y/click-events-have-key-events': 'warn',
      'jsx-a11y/no-noninteractive-element-interactions': 'warn',
      'react/no-array-index-key': 'warn',
      'jsx-a11y/label-has-associated-control': 'warn',
      'jsx-a11y/no-autofocus': 'warn',
      'react/no-unstable-nested-components': 'warn',
      'jsx-a11y/no-noninteractive-tabindex': 'warn',
      'jsx-a11y/no-static-element-interactions': 'warn',
      'jsx-a11y/interactive-supports-focus': 'warn',
      'react/no-unescaped-entities': 'warn',
      'jsx-a11y/control-has-associated-label': 'warn',
      'jsx-a11y/anchor-is-valid': 'warn',
      'jsx-a11y/img-redundant-alt': 'warn',
    },
  },

  // last: switches off every style rule that would fight the formatter (Prettier owns layout)
  prettier,
];
