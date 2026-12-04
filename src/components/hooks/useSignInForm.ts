import { useCallback, useEffect, useState, type SubmitEvent } from "react";
import { validateSignIn, type SignInFieldErrors } from "@/lib/services/sign-in";

// How long a sending may take before the button is given back.
const SENDING_TIMEOUT_MS = 15_000;

// Puts the keyboard focus on the first field with an error (the inputs carry the field names as ids), so a screen reader
// starts there instead of staying silent on the button.
function focusFirstInvalid(errors: SignInFieldErrors) {
  const field = (["email", "password"] as const).find((name) => errors[name]);
  if (field) {
    document.getElementById(field)?.focus();
  }
}

/**
 * State and submit handler of the sign-in form. The form is sent by the browser itself, so that it works without
 * JavaScript and the route answers with a redirect; this only stops a form with missing fields and shows that a valid one
 * is on its way.
 */
export function useSignInForm(initialEmail: string) {
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<SignInFieldErrors>({});
  const [pending, setPending] = useState(false);

  // The server's HTML is a working form before the script arrives: what was typed or filled in by then is in the inputs
  // only, and the next render would write the state back over it. So it is taken over as soon as React has the form.
  const formRef = useCallback((form: HTMLFormElement | null) => {
    if (!form) {
      return;
    }
    const typed = (field: keyof SignInFieldErrors) => (form.elements.namedItem(field) as HTMLInputElement).value;
    setEmail(typed("email"));
    setPassword(typed("password"));
  }, []);

  // "Back" can bring this very page back from the browser's memory, with the button still locked from the sending.
  useEffect(() => {
    const unlock = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setPending(false);
      }
    };
    window.addEventListener("pageshow", unlock);
    return () => {
      window.removeEventListener("pageshow", unlock);
    };
  }, []);

  // A sending stopped by Esc or "Stop" fires no event, so the lock also ends by itself.
  useEffect(() => {
    if (!pending) {
      return;
    }
    const timer = setTimeout(() => {
      setPending(false);
    }, SENDING_TIMEOUT_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [pending]);

  function change(field: keyof SignInFieldErrors, value: string) {
    (field === "email" ? setEmail : setPassword)(value);
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    const next = validateSignIn(email, password);
    setErrors(next);
    if (pending || Object.keys(next).length > 0) {
      event.preventDefault();
      focusFirstInvalid(next);
      return;
    }
    // No preventDefault: the browser goes on and sends the form.
    setPending(true);
  }

  return { formRef, email, password, errors, pending, change, submit };
}
