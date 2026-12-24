import type { ComponentProps, ReactElement } from "react";

export * from "./built/kit";

/** Parts that work, but that the export has no types for. */
export declare function SkeletonRows(props: { rows?: number }): ReactElement;

// The export's types leave out what a part passes on to the element in it.
type Input = Pick<
  ComponentProps<"input">,
  | "autoCapitalize"
  | "autoComplete"
  | "autoFocus"
  | "defaultValue"
  | "disabled"
  | "form"
  | "id"
  | "inputMode"
  | "maxLength"
  | "minLength"
  | "name"
  | "placeholder"
  | "readOnly"
  | "required"
  | "spellCheck"
>;
type Choice = Pick<
  ComponentProps<"input">,
  "disabled" | "form" | "id" | "name" | "required" | "value"
>;
type Pressed = Pick<
  ComponentProps<"button">,
  | "autoFocus"
  | "className"
  | "form"
  | "formAction"
  | "formNoValidate"
  | "id"
  | "name"
  | "title"
  | "type"
  | "value"
>;

declare module "./built/kit" {
  interface ButtonProps extends Pressed {}
  interface IconButtonProps extends Pressed {
    disabled?: boolean;
    onClick?: ComponentProps<"button">["onClick"];
  }
  interface ExternalLinkButtonProps {
    className?: string;
    onClick?: ComponentProps<"a">["onClick"];
    size?: ButtonProps["size"];
  }
  interface TextFieldProps
    extends Input,
      Pick<ComponentProps<"input">, "onInput" | "onPaste" | "ref"> {
    type?: "date" | "email" | "number" | "search" | "tel" | "text" | "url";
  }
  interface PasswordFieldProps
    extends Omit<Input, "autoComplete">,
      Pick<ComponentProps<"input">, "onInput" | "onPaste" | "ref"> {
    invalid?: boolean;
    size?: "touch";
  }
  interface SearchFieldProps extends Omit<Input, "defaultValue"> {
    defaultValue?: string;
    size?: "touch";
  }
  interface TextAreaProps
    extends Pick<
      ComponentProps<"textarea">,
      | "defaultValue"
      | "disabled"
      | "form"
      | "id"
      | "maxLength"
      | "name"
      | "placeholder"
      | "required"
    > {}
  interface CheckboxProps extends Choice {}
  interface SwitchProps extends Choice {}
  interface CardProps {
    className?: string;
    id?: string;
  }
  interface TextLinkProps extends Pick<ComponentProps<"a">, "download"> {}
  interface CodeInputProps extends Pick<Input, "id" | "name"> {
    "aria-describedby"?: string;
  }
  interface AuthCardProps {
    className?: string;
    /** For screen readers, beside the title. */
    label?: string;
  }
  interface ListRowProps {
    /** As high as a row with a subtitle, also without one. */
    two?: boolean;
  }
  interface EmptyStateProps {
    heading?: "h1" | "h2" | "h3";
  }
  interface SuccessStateProps {
    heading?: "h1" | "h2" | "h3";
  }
}
