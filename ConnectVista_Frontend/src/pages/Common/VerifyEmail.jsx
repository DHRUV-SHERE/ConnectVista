import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import StatusPage from "../../components/Common/StatusPage";
import { Button, Spinner } from "../../components/ui";
import accountAPI from "../../services/accountAPI";

/** Landing page for the e-mail confirmation link sent when a user changes their login e-mail. */
export default function VerifyEmail() {
  const { token } = useParams();
  const [state, setState] = useState({ status: "loading", message: "" });
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // the token is single-use: never submit twice (StrictMode)
    started.current = true;
    accountAPI
      .verifyEmail(token)
      .then(() => setState({ status: "ok", message: "" }))
      .catch((err) =>
        setState({
          status: "error",
          message: err?.userMessage || err?.response?.data?.message || "This link is invalid or has expired.",
        })
      );
  }, [token]);

  if (state.status === "loading") {
    return (
      <StatusPage title="Confirming your e-mail" text="One moment please.">
        <Spinner size="lg" label="Confirming your e-mail" className="text-brand" />
      </StatusPage>
    );
  }
  if (state.status === "ok") {
    return (
      <StatusPage title="E-mail confirmed" text="Your login e-mail has been updated. Use it the next time you sign in.">
        <Button as={Link} to="/login">Go to login</Button>
      </StatusPage>
    );
  }
  return (
    <StatusPage title="We couldn't confirm that link" text={state.message} tone="danger">
      <Button as={Link} to="/login" variant="secondary">Back to login</Button>
    </StatusPage>
  );
}
