import { useId } from 'react'
import * as DropdownMenuPrimitive from '@radix-ui/react-dropdown-menu'
import * as SwitchPrimitive from '@radix-ui/react-switch'
import * as TabsPrimitive from '@radix-ui/react-tabs'
import * as TooltipPrimitive from '@radix-ui/react-tooltip'
import { Check } from 'lucide-react'
import { cn } from './cn'

export function UiTabs({ value, onValueChange, label, items, className }) {
  return (
    <TabsPrimitive.Root value={value} onValueChange={onValueChange} className={cn('ui-tabs', className)}>
      <TabsPrimitive.List className="ui-tabs-list" aria-label={label}>
        {items.map((item) => (
          <TabsPrimitive.Trigger className="ui-tabs-trigger" value={item.value} key={item.value}>
            {item.label}
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>
      {items.map((item) => (
        <TabsPrimitive.Content className="ui-tabs-content" value={item.value} key={item.value}>
          {item.content}
        </TabsPrimitive.Content>
      ))}
    </TabsPrimitive.Root>
  )
}

export function UiSwitch({ checked, onCheckedChange, label, disabled = false, id: suppliedId }) {
  const generatedId = useId()
  const id = suppliedId || generatedId
  return (
    <label className={cn('ui-switch-field', disabled && 'is-disabled')} htmlFor={id}>
      <span>{label}</span>
      <SwitchPrimitive.Root id={id} className="ui-switch" checked={checked} onCheckedChange={onCheckedChange} disabled={disabled}>
        <SwitchPrimitive.Thumb className="ui-switch-thumb" />
      </SwitchPrimitive.Root>
    </label>
  )
}

export function UiTooltip({ content, children, side = 'top' }) {
  return (
    <TooltipPrimitive.Provider delayDuration={350}>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content className="ui-tooltip" side={side} sideOffset={6}>
            {content}
            <TooltipPrimitive.Arrow className="ui-tooltip-arrow" />
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  )
}

export function UiDropdownMenu({ trigger, items, label = 'Open menu' }) {
  return (
    <DropdownMenuPrimitive.Root>
      <DropdownMenuPrimitive.Trigger asChild aria-label={label}>{trigger}</DropdownMenuPrimitive.Trigger>
      <DropdownMenuPrimitive.Portal>
        <DropdownMenuPrimitive.Content className="ui-menu-content" sideOffset={6} align="end">
          {items.map((item) => (
            <DropdownMenuPrimitive.Item
              className="ui-menu-item"
              key={item.value}
              disabled={item.disabled}
              onSelect={item.onSelect}
            >
              <span>{item.label}</span>
              {item.selected && <Check size={16} aria-label="Selected" />}
            </DropdownMenuPrimitive.Item>
          ))}
          <DropdownMenuPrimitive.Arrow className="ui-menu-arrow" />
        </DropdownMenuPrimitive.Content>
      </DropdownMenuPrimitive.Portal>
    </DropdownMenuPrimitive.Root>
  )
}
