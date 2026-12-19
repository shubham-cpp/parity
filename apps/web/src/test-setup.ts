import { configure } from '@testing-library/react';

// The first page of a test file loads its code then, which can take over a second on a busy computer.
configure({ asyncUtilTimeout: 5_000 });
