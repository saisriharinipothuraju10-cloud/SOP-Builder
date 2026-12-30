import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/types';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  refreshProfile: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (
    email: string,
    password: string,
    fullName: string,
    jobTitle: string
  ) => Promise<{ error: string | null; needsConfirmation: boolean }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const profileFetchedFor = useRef<string | null>(null);

  async function loadProfile(userId: string) {
    if (profileFetchedFor.current === userId) return;
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();
    if (data) {
      setProfile(data);
      profileFetchedFor.current = userId;
    }
  }

  async function refreshProfile() {
    const { data } = await supabase.auth.getUser();
    if (data.user) {
      profileFetchedFor.current = null;
      await loadProfile(data.user.id);
    }
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (data.session?.user) loadProfile(data.session.user.id);
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      if (nextSession?.user) {
        (async () => {
          profileFetchedFor.current = null;
          await loadProfile(nextSession.user.id);
        })();
      } else {
        setProfile(null);
        profileFetchedFor.current = null;
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  async function signIn(email: string, password: string) {
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (error) {
      if (error.message.includes('Invalid login') || error.status === 400) {
        return { error: 'Invalid email or password. Please try again.' };
      }
      if (error.message.includes('Email not confirmed')) {
        return { error: 'Please confirm your email address before signing in.' };
      }
      return { error: 'Could not sign in. Please try again in a moment.' };
    }
    return { error: null };
  }

  async function signUp(
    email: string,
    password: string,
    fullName: string,
    jobTitle: string
  ) {
    const { data, error } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: {
        data: { full_name: fullName, job_title: jobTitle },
      },
    });
    if (error) {
      if (error.message.includes('already registered') || error.message.includes('already exists')) {
        return { error: 'An account with this email already exists. Try signing in instead.', needsConfirmation: false };
      }
      if (error.message.includes('weak_password') || error.message.toLowerCase().includes('weak')) {
        return {
          error: 'That password is too common or easy to guess. Please choose a longer password with a mix of letters, numbers, and symbols.',
          needsConfirmation: false,
        };
      }
      if (error.message.includes('Password') && error.message.toLowerCase().includes('characters')) {
        return { error: error.message, needsConfirmation: false };
      }
      if (error.message.includes('valid email')) {
        return { error: 'Please enter a valid email address.', needsConfirmation: false };
      }
      return { error: 'Could not create the account. Please try again in a moment.', needsConfirmation: false };
    }
    if (data.session === null && data.user) {
      return { error: null, needsConfirmation: true };
    }
    return { error: null, needsConfirmation: false };
  }

  async function signOut() {
    await supabase.auth.signOut();
  }

  return (
    <AuthContext.Provider
      value={{ session, user: session?.user ?? null, profile, loading, refreshProfile, signIn, signUp, signOut }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
