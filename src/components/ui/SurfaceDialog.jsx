import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { cn } from './cn'

export default function SurfaceDialog({
  open,
  onOpenChange,
  trigger,
  title,
  description,
  children,
  footer,
  placement = 'right',
  className,
  closeLabel = 'Close',
}) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false)
  const isOpen = open ?? uncontrolledOpen
  const handleOpenChange = (nextOpen) => {
    if (open === undefined) setUncontrolledOpen(nextOpen)
    onOpenChange?.(nextOpen)
  }
  const reduceMotion = useReducedMotion()
  const vertical = placement === 'bottom'
  const centered = placement === 'center'
  const panelInitial = reduceMotion
    ? { opacity: 0 }
    : centered
      ? { opacity: 0, scale: .96 }
      : vertical
        ? { opacity: 0, y: 28 }
        : { opacity: 0, x: 24 }

  return (
    <Dialog.Root open={isOpen} onOpenChange={handleOpenChange}>
      {trigger && <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>}
      <Dialog.Portal forceMount>
        <AnimatePresence>
          {isOpen && (
            <>
              <Dialog.Overlay asChild forceMount>
                <motion.div
                  className="ui-dialog-overlay"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: reduceMotion ? 0 : 0.18 }}
                />
              </Dialog.Overlay>
              <Dialog.Content asChild forceMount>
                <motion.div
                  className={cn(
                    'ui-dialog-content',
                    centered ? 'ui-dialog-modal' : vertical ? 'ui-dialog-bottom' : 'ui-dialog-drawer',
                    className,
                  )}
                  initial={panelInitial}
                  animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
                  exit={panelInitial}
                  transition={{ duration: reduceMotion ? 0 : 0.2, ease: 'easeOut' }}
                >
                  <header className="ui-dialog-header">
                    <div className="ui-dialog-heading">
                      <Dialog.Title className="ui-dialog-title">{title}</Dialog.Title>
                      {description && <Dialog.Description className="ui-dialog-description">{description}</Dialog.Description>}
                    </div>
                    <Dialog.Close asChild>
                      <button type="button" className="ui-icon-button" aria-label={closeLabel}>
                        <X size={18} aria-hidden="true" />
                      </button>
                    </Dialog.Close>
                  </header>
                  <div className="ui-dialog-body">{children}</div>
                  {footer && <footer className="ui-dialog-footer">{footer}</footer>}
                </motion.div>
              </Dialog.Content>
            </>
          )}
        </AnimatePresence>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
