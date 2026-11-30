import { createContext, useContext, useEffect } from 'react';

export const GameFocusContext = createContext<(focused: boolean) => void>(() => {});
/** Focus mode ends immediately on result, disconnect or unmount. */
export function useGameFocus(active: boolean) {
  const setFocused = useContext(GameFocusContext);
  useEffect(() => {
    setFocused(active);
    if (active) { window.scrollTo(0, 0); document.documentElement.classList.add('game-focus-lock'); }
    return () => { setFocused(false); document.documentElement.classList.remove('game-focus-lock'); };
  }, [active, setFocused]);
}
