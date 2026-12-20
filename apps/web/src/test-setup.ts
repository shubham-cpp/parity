import { configure } from '@testing-library/react';

// The first page of a test file loads its code then, which can take over a second on a busy computer.
configure({ asyncUtilTimeout: 5_000 });

// jsdom draws nothing, so it has no animations. Some tests run without a page at all.
if (typeof Element !== 'undefined') Element.prototype.animate = () => ({}) as Animation;
