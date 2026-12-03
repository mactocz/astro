import { useEffect, useState, type SubmitEvent } from "react";
import { validateSignIn, type SignInFieldErrors } from "@/lib/services/sign-in";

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

  function change(field: keyof SignInFieldErrors, value: string) {
    (field === "email" ? setEmail : setPassword)(value);
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    const next = validateSignIn(email, password);
    setErrors(next);
    if (pending || Object.keys(next).length > 0) {
      event.preventDefault();
      return;
    }
    // No preventDefault: the browser goes on and sends the form.
    setPending(true);
  }

  return { email, password, errors, pending, change, submit };
}
