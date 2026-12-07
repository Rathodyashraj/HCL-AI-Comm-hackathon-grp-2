import Field, { a11yProps, controlClass } from './Field.jsx';

/** options: [{ value, label }] */
export default function Select({
  id,
  label,
  hint,
  error,
  required,
  className,
  options,
  placeholder = 'Choose…',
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
      <select
        id={id}
        required={required}
        className={controlClass(error)}
        {...a11yProps(id, { error, hint })}
        {...props}
      >
        <option value="">{placeholder}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}
