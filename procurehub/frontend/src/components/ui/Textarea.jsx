import Field, { a11yProps, controlClass } from './Field.jsx';

export default function Textarea({
  id,
  label,
  hint,
  error,
  required,
  className,
  rows = 3,
  ...props
}) {
  return (
    <Field
      id={id}
      label={label}
      hint={hint}
      error={error}
      required={required}
      className={className}
    >
      <textarea
        id={id}
        rows={rows}
        required={required}
        className={controlClass(error)}
        {...a11yProps(id, { error, hint })}
        {...props}
      />
    </Field>
  );
}
