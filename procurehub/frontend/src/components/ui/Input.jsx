import Field, { a11yProps, controlClass } from './Field.jsx';

export default function Input({ id, label, hint, error, required, className, ...props }) {
  return (
    <Field
      id={id}
      label={label}
      hint={hint}
      error={error}
      required={required}
      className={className}
    >
      <input
        id={id}
        required={required}
        className={controlClass(error)}
        {...a11yProps(id, { error, hint })}
        {...props}
      />
    </Field>
  );
}
