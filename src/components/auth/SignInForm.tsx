import { useState } from "react";
import { Mail, Lock, LogIn } from "lucide-react";
import { FormField } from "@/components/auth/FormField";
import { PasswordToggle } from "@/components/auth/PasswordToggle";
import { SubmitButton } from "@/components/auth/SubmitButton";
import { ServerError } from "@/components/auth/ServerError";
import { useSignInForm } from "@/components/hooks/useSignInForm";

interface Props {
  serverError?: string | null;
  /** The e-mail of a failed attempt, so that it does not have to be typed again. */
  initialEmail?: string;
}

export default function SignInForm({ serverError, initialEmail = "" }: Props) {
  const { formRef, email, password, errors, pending, change, submit } = useSignInForm(initialEmail);
  const [showPassword, setShowPassword] = useState(false);

  return (
    <form ref={formRef} method="POST" action="/api/auth/signin" className="space-y-4" onSubmit={submit} noValidate>
      <FormField
        id="email"
        type="email"
        label="E-mail"
        value={email}
        onChange={(v) => {
          change("email", v);
        }}
        placeholder="adres@firma.pl"
        autoComplete="username"
        error={errors.email}
        icon={<Mail className="size-4" />}
      />

      <FormField
        id="password"
        label="Hasło"
        type={showPassword ? "text" : "password"}
        value={password}
        onChange={(v) => {
          change("password", v);
        }}
        placeholder="Twoje hasło"
        autoComplete="current-password"
        error={errors.password}
        icon={<Lock className="size-4" />}
        endContent={
          <PasswordToggle
            visible={showPassword}
            onToggle={() => {
              setShowPassword(!showPassword);
            }}
          />
        }
      />

      <ServerError message={serverError} />

      <SubmitButton pending={pending} pendingText="Logowanie..." icon={<LogIn className="size-4" />}>
        Zaloguj się
      </SubmitButton>
    </form>
  );
}
