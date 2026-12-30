import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { env } from '@/lib/env';
import { getSupabaseClient } from '@/lib/supabase';

export interface DesignerUser {
  id: string;
  email: string;
  fullName: string;
  isDemo: boolean;
}

interface AuthContextValue {
  user: DesignerUser | null;
  loading: boolean;
  isConfigured: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (
    email: string,
    password: string,
    fullName: string,
  ) => Promise<{ error: string | null }>;
  signInDemo: () => void;
  signOut: () => Promise<void>;
}

const DEMO_STORAGE_KEY = 'dotted.demo.user';

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<DesignerUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      const saved = window.localStorage.getItem(DEMO_STORAGE_KEY);
      if (saved) {
        try {
          setUser(JSON.parse(saved) as DesignerUser);
        } catch {
          window.localStorage.removeItem(DEMO_STORAGE_KEY);
        }
      }
      setLoading(false);
      return;
    }

    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      const sessionUser = data.session?.user;
      if (sessionUser) {
        setUser({
          id: sessionUser.id,
          email: sessionUser.email ?? '',
          fullName:
            (sessionUser.user_metadata?.full_name as string | undefined) ??
            sessionUser.email ??
            'Designer',
          isDemo: false,
        });
      }
      setLoading(false);
    });

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      const sessionUser = session?.user;
      if (sessionUser) {
        setUser({
          id: sessionUser.id,
          email: sessionUser.email ?? '',
          fullName:
            (sessionUser.user_metadata?.full_name as string | undefined) ??
            sessionUser.email ??
            'Designer',
          isDemo: false,
        });
      } else {
        setUser(null);
      }
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      isConfigured: env.isSupabaseConfigured,
      async signIn(email, password) {
        const supabase = getSupabaseClient();
        if (!supabase) {
          return {
            error:
              'Supabase is not configured in .env.local. Use "Open local preview" below to explore Phase 1.',
          };
        }
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        return { error: error ? error.message : null };
      },
      async signUp(email, password, fullName) {
        const supabase = getSupabaseClient();
        if (!supabase) {
          return {
            error:
              'Supabase is not configured in .env.local. Use "Open local preview" below to explore Phase 1.',
          };
        }
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { full_name: fullName } },
        });
        return { error: error ? error.message : null };
      },
      signInDemo() {
        const demoUser: DesignerUser = {
          id: 'demo-designer-01',
          email: 'studio@dotted.local',
          fullName: 'Local Preview Designer',
          isDemo: true,
        };
        window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(demoUser));
        setUser(demoUser);
      },
      async signOut() {
        const supabase = getSupabaseClient();
        if (supabase) {
          await supabase.auth.signOut();
        }
        window.localStorage.removeItem(DEMO_STORAGE_KEY);
        setUser(null);
      },
    }),
    [user, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
