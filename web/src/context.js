import { createContext, useContext } from 'react';

export const AppCtx = createContext({
  settings: null,
  system: null,
  reloadSettings: () => {},
  reloadSystem: () => {},
  live: false,
  navigate: () => {},
});

export const useApp = () => useContext(AppCtx);
