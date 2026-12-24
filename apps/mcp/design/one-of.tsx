"use client";

import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useState,
} from "react";

const Group = createContext<{
  isBusy: boolean;
  setIsBusy(isBusy: boolean): void;
}>({ isBusy: false, setIsBusy: () => {} });

/** Around forms of which only one makes sense. While one is sent, no SubmitButton in the others can be pressed. */
export function OneOf({ children }: { children: ReactNode }) {
  const [isBusy, setIsBusy] = useState(false);
  return <Group value={{ isBusy, setIsBusy }}>{children}</Group>;
}

/** Tells the others that this one is sent, and says whether one of them is. */
export function useOneOf(isSent: boolean): boolean {
  const { isBusy, setIsBusy } = useContext(Group);
  useEffect(() => {
    if (!isSent) return;
    setIsBusy(true);
    return () => setIsBusy(false);
  }, [isSent, setIsBusy]);
  return isBusy && !isSent;
}
