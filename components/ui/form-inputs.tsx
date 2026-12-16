'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'
import { Label } from './label'
import { Input } from './input'
import { Textarea } from './textarea'
import { Checkbox } from './checkbox'
import { Switch } from './switch'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select'
import { DatePicker } from './date-picker'
import { DollarSign } from '@/components/ui/icons'

interface FieldWrapperProps {
  label?: string
  helperText?: string
  error?: string
  required?: boolean
  children: React.ReactNode
  className?: string
  htmlFor?: string
}

export function FieldWrapper({
  label,
  helperText,
  error,
  required,
  children,
  className,
  htmlFor,
}: FieldWrapperProps) {
  return (
    <div className={cn('space-y-1.5 w-full', className)}>
      {label && (
        <Label htmlFor={htmlFor} className="text-xs font-semibold text-muted-foreground flex items-center gap-1">
          {label}
          {required && <span className="text-destructive font-bold">*</span>}
        </Label>
      )}
      {children}
      {error ? (
        <p className="text-[11px] font-semibold text-destructive mt-1">{error}</p>
      ) : helperText ? (
        <p className="text-[11px] text-muted-foreground leading-normal mt-1">{helperText}</p>
      ) : null}
    </div>
  )
}

interface FormInputProps extends React.ComponentPropsWithoutRef<typeof Input> {
  label?: string
  helperText?: string
  error?: string
}

export const FormInput = React.forwardRef<HTMLInputElement, FormInputProps>(
  ({ label, helperText, error, required, className, id, ...props }, ref) => {
    return (
      <FieldWrapper label={label} helperText={helperText} error={error} required={required} htmlFor={id}>
        <Input
          id={id}
          ref={ref}
          className={cn(error && 'border-destructive focus-visible:ring-destructive/30', className)}
          required={required}
          {...props}
        />
      </FieldWrapper>
    )
  }
)
FormInput.displayName = 'FormInput'

interface FormTextareaProps extends React.ComponentPropsWithoutRef<typeof Textarea> {
  label?: string
  helperText?: string
  error?: string
}

export const FormTextarea = React.forwardRef<HTMLTextAreaElement, FormTextareaProps>(
  ({ label, helperText, error, required, className, id, ...props }, ref) => {
    return (
      <FieldWrapper label={label} helperText={helperText} error={error} required={required} htmlFor={id}>
        <Textarea
          id={id}
          ref={ref}
          className={cn(error && 'border-destructive focus-visible:ring-destructive/30', className)}
          required={required}
          {...props}
        />
      </FieldWrapper>
    )
  }
)
FormTextarea.displayName = 'FormTextarea'

interface FormCurrencyProps extends Omit<FormInputProps, 'type'> {}

export const FormCurrency = React.forwardRef<HTMLInputElement, FormCurrencyProps>(
  ({ label, helperText, error, required, className, id, ...props }, ref) => {
    return (
      <FieldWrapper label={label} helperText={helperText} error={error} required={required} htmlFor={id}>
        <div className="relative">
          <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            id={id}
            ref={ref}
            type="number"
            step="0.01"
            className={cn('pl-9', error && 'border-destructive focus-visible:ring-destructive/30', className)}
            required={required}
            {...props}
          />
        </div>
      </FieldWrapper>
    )
  }
)
FormCurrency.displayName = 'FormCurrency'

interface FormDatePickerProps {
  label?: string
  helperText?: string
  error?: string
  required?: boolean
  value?: string
  onChange?: (e: { target: { value: string } }) => void
  onValueChange?: (val: string) => void
  placeholder?: string
  disabled?: boolean
  className?: string
  id?: string
}

export function FormDatePicker({
  label,
  helperText,
  error,
  required,
  value,
  onChange,
  onValueChange,
  placeholder = 'Pick a date',
  disabled,
  className,
  id,
}: FormDatePickerProps) {
  return (
    <FieldWrapper label={label} helperText={helperText} error={error} required={required} htmlFor={id}>
      <DatePicker
        id={id}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        className={cn(error && 'border-destructive', className)}
        onChange={(nextVal) => {
          onValueChange?.(nextVal)
          onChange?.({ target: { value: nextVal } })
        }}
      />
    </FieldWrapper>
  )
}

interface FormSelectProps {
  label?: string
  helperText?: string
  error?: string
  required?: boolean
  disabled?: boolean
  placeholder?: string
  className?: string
  id?: string
  value?: string
  defaultValue?: string
  options: { label: string; value: string }[]
  onValueChange?: (value: string) => void
  onChange?: (e: { target: { value: string } }) => void
}

const EMPTY_SENTINEL = '__shadcn_empty__'

export const FormSelect = React.forwardRef<HTMLButtonElement, FormSelectProps>(
  ({ label, helperText, error, required, disabled, placeholder = 'Select...', options, className, id, value, defaultValue, onValueChange, onChange }, ref) => {
    const normalizedValue = value === '' ? EMPTY_SENTINEL : value
    const normalizedDefault = defaultValue === '' ? EMPTY_SENTINEL : defaultValue

    return (
      <FieldWrapper label={label} helperText={helperText} error={error} required={required} htmlFor={id}>
        <Select
          value={normalizedValue}
          defaultValue={normalizedDefault}
          disabled={disabled}
          onValueChange={(val) => {
            const resolved = val === EMPTY_SENTINEL ? '' : val
            onValueChange?.(resolved)
            onChange?.({ target: { value: resolved } })
          }}
        >
          <SelectTrigger
            id={id}
            ref={ref}
            className={cn(error && 'border-destructive focus:ring-destructive/30', className)}
          >
            <SelectValue placeholder={placeholder} />
          </SelectTrigger>
          <SelectContent>
            {options.map((opt) => (
              <SelectItem key={opt.value || EMPTY_SENTINEL} value={opt.value === '' ? EMPTY_SENTINEL : opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FieldWrapper>
    )
  }
)
FormSelect.displayName = 'FormSelect'

interface FormCheckboxProps {
  label: string
  description?: string
  error?: string
  checked?: boolean
  disabled?: boolean
  className?: string
  id?: string
  onCheckedChange?: (checked: boolean) => void
  onChange?: (e: { target: { checked: boolean } }) => void
}

export function FormCheckbox({
  label,
  description,
  error,
  checked,
  disabled,
  className,
  id,
  onCheckedChange,
  onChange,
}: FormCheckboxProps) {
  const autoId = React.useId()
  const fieldId = id || autoId
  return (
    <div className="space-y-1">
      <div className={cn('flex items-start gap-2.5 text-xs text-foreground/90 font-medium', className)}>
        <Checkbox
          id={fieldId}
          checked={checked}
          disabled={disabled}
          onCheckedChange={(state) => {
            const boolVal = state === true
            onCheckedChange?.(boolVal)
            onChange?.({ target: { checked: boolVal } })
          }}
          className={cn('mt-0.5', error && 'border-destructive')}
        />
        <label htmlFor={fieldId} className="space-y-0.5 cursor-pointer select-none">
          <span>{label}</span>
          {description && <p className="text-[10px] text-muted-foreground font-normal leading-tight">{description}</p>}
        </label>
      </div>
      {error && <p className="text-[10px] font-medium text-destructive mt-0.5">{error}</p>}
    </div>
  )
}

interface FormSwitchProps {
  label: string
  description?: string
  checked?: boolean
  disabled?: boolean
  className?: string
  id?: string
  onCheckedChange?: (checked: boolean) => void
  onChange?: (e: { target: { checked: boolean } }) => void
}

export function FormSwitch({
  label,
  description,
  checked,
  disabled,
  className,
  id,
  onCheckedChange,
  onChange,
}: FormSwitchProps) {
  const autoId = React.useId()
  const fieldId = id || autoId
  return (
    <label
      htmlFor={fieldId}
      className={cn(
        'flex items-center justify-between gap-4 cursor-pointer select-none p-2 rounded-lg hover:bg-muted/30 transition-colors',
        className
      )}
    >
      <div className="space-y-0.5 text-xs font-semibold text-foreground/95">
        <p>{label}</p>
        {description && <p className="text-[10px] text-muted-foreground font-normal leading-normal">{description}</p>}
      </div>
      <Switch
        id={fieldId}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(boolVal) => {
          onCheckedChange?.(boolVal)
          onChange?.({ target: { checked: boolVal } })
        }}
      />
    </label>
  )
}
