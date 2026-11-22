'use client';

import { Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { Button } from './ui/button';

export default function ThemeToggler() {
  const { resolvedTheme, setTheme } = useTheme();

  return (
    <Button
      type="button"
      onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
      size="icon"
      aria-label="Toggle theme"
      className="group rounded-lg border-none bg-transparent shadow-none hover:bg-blue-600/5"
    >
      <Moon aria-hidden="true" className="absolute size-6 rotate-90 scale-0 transition-all group-hover:text-blue-500 dark:rotate-0 dark:scale-100 dark:text-white" />
      <Sun aria-hidden="true" className="size-6 rotate-0 scale-100 text-black transition-all group-hover:text-blue-500 dark:-rotate-90 dark:scale-0" />
      <span className="sr-only">Toggle theme</span>
    </Button>
  );
}
