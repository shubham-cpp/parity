import { createContext } from 'react';

/** Where in the bar at the top a page puts its steps. Null before the bar is there. */
export const StepsPlace = createContext<HTMLElement | null>(null);
