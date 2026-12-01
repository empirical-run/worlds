import { type ReactNode, useEffect, useId, useRef } from "react";
import { Form } from "react-router";

import { Button, type ButtonVariant, TextButton } from "./Button";
import { type ActionResult, FormError, useSubmitting } from "./forms";

export function FormDialog({
  intent,
  title,
  trigger,
  triggerVariant,
  triggerStyle = "button",
  submitLabel,
  submitVariant = "primary",
  result,
  children,
}: {
  intent: string;
  title: string;
  trigger: string;
  triggerVariant?: ButtonVariant;
  triggerStyle?: "button" | "text";
  submitLabel: string;
  submitVariant?: ButtonVariant;
  result?: ActionResult;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const submitting = useSubmitting(intent);
  const status = !submitting && result?.intent === intent ? result : undefined;
  useEffect(() => {
    if (result?.intent === intent && !result.error) {
      dialog.current?.close();
    }
  }, [result, intent]);
  const open = () => dialog.current?.showModal();
  const close = () => dialog.current?.close();
  return (
    <>
      {triggerStyle === "text" ? (
        <TextButton onClick={open}>{trigger}</TextButton>
      ) : (
        <Button variant={triggerVariant} onClick={open}>
          {trigger}
        </Button>
      )}
      <dialog ref={dialog} className="dialog" aria-labelledby={titleId}>
        <Form className="dialog-form" method="post">
          <h2 id={titleId}>{title}</h2>
          <input type="hidden" name="intent" value={intent} />
          {children}
          {status?.error && <FormError error={status.error} />}
          <div className="dialog-actions">
            <Button onClick={close}>Cancel</Button>
            <Button variant={submitVariant} type="submit" disabled={submitting}>
              {submitLabel}
            </Button>
          </div>
        </Form>
      </dialog>
    </>
  );
}

export function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="field">
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && <p className="field-hint">{hint}</p>}
    </div>
  );
}
