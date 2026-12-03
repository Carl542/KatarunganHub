"use client";

import { createContext, useContext } from "react";

const CurrentProfileContext = createContext(null);

export function CurrentProfileProvider({ profile, children }) {
  return <CurrentProfileContext.Provider value={profile}>{children}</CurrentProfileContext.Provider>;
}

export function useCurrentProfile() {
  return useContext(CurrentProfileContext);
}
