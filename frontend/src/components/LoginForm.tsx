import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { LogoMark } from '@/components/layout/Logo';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorNote,
  Input,
  Label,
} from '@/components/ui/primitives';
import { setAuth } from '@/hooks/useAuth';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

export function LoginForm({
  title,
  allowRegister = false,
  className,
}: {
  title: string;
  allowRegister?: boolean;
  className?: string;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const m = useMutation({
    mutationFn: async () => {
      if (mode === 'register') await api.register(email, password);
      return api.login(email, password);
    },
    onSuccess: (r) => setAuth(r),
  });
  return (
    <Card className={cn('w-full', className)}>
      <CardHeader className="flex-row items-center gap-3 space-y-0">
        <LogoMark className="h-9 w-9" />
        <CardTitle>{mode === 'login' ? title : 'Create a developer account'}</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            m.mutate();
          }}
        >
          <div>
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              minLength={mode === 'register' ? 10 : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          <ErrorNote error={m.error} />
          <Button type="submit" className="w-full" disabled={m.isPending}>
            {mode === 'login' ? 'Sign in' : 'Create account'}
          </Button>
          {allowRegister && (
            <button
              type="button"
              className="w-full text-center text-xs text-muted-foreground hover:underline"
              onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
            >
              {mode === 'login' ? 'No account? Register' : 'Have an account? Sign in'}
            </button>
          )}
        </form>
      </CardContent>
    </Card>
  );
}
