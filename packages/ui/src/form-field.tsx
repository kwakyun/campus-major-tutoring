import type { InputHTMLAttributes, TextareaHTMLAttributes, SelectHTMLAttributes, ReactNode } from "react";

export interface FormFieldBaseProps {
  label: string;
  fieldId: string;
  errorText?: string;
  helperText?: string;
  required?: boolean;
}

export interface InputFormFieldProps
  extends FormFieldBaseProps,
    Omit<InputHTMLAttributes<HTMLInputElement>, "id"> {
  as?: "input";
}

export interface TextareaFormFieldProps
  extends FormFieldBaseProps,
    Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "id"> {
  as: "textarea";
}

export interface SelectFormFieldProps
  extends FormFieldBaseProps,
    Omit<SelectHTMLAttributes<HTMLSelectElement>, "id"> {
  as: "select";
  children: ReactNode;
}

export type FormFieldProps = InputFormFieldProps | TextareaFormFieldProps | SelectFormFieldProps;

export function FormField(props: FormFieldProps) {
  const { label, fieldId, errorText, helperText, required, as = "input", className = "", ...rest } = props;

  const helperId = `${fieldId}-helper`;
  const errorId = `${fieldId}-error`;
  const callerDescribedBy = (rest as { "aria-describedby"?: string })["aria-describedby"];
  const describedByParts = [
    callerDescribedBy,
    errorText ? errorId : helperText ? helperId : undefined,
  ].filter(Boolean);
  const describedBy = describedByParts.length > 0 ? describedByParts.join(" ") : undefined;

  const a11yProps = {
    "aria-invalid": errorText ? true : undefined,
    "aria-describedby": describedBy,
    "aria-required": required ? true : undefined,
    required,
  };

  return (
    <div className={`cmt-form-field ${errorText ? "cmt-form-field--error" : ""} ${className}`.trim()}>
      <label htmlFor={fieldId} className="cmt-form-field__label">
        {label}
        {required ? (
          <span className="cmt-form-field__required" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>

      {as === "textarea" ? (
        <textarea
          id={fieldId}
          className="cmt-form-field__textarea"
          {...(rest as TextareaHTMLAttributes<HTMLTextAreaElement>)}
          {...a11yProps}
        />
      ) : as === "select" ? (
        <select
          id={fieldId}
          className="cmt-form-field__select"
          {...(rest as SelectHTMLAttributes<HTMLSelectElement>)}
          {...a11yProps}
        >
          {(props as SelectFormFieldProps).children}
        </select>
      ) : (
        <input
          id={fieldId}
          className="cmt-form-field__input"
          {...(rest as InputHTMLAttributes<HTMLInputElement>)}
          {...a11yProps}
        />
      )}

      {helperText && !errorText ? (
        <p id={helperId} className="cmt-form-field__helper">
          {helperText}
        </p>
      ) : null}

      {errorText ? (
        <p id={errorId} role="alert" className="cmt-form-field__error">
          {errorText}
        </p>
      ) : null}
    </div>
  );
}
