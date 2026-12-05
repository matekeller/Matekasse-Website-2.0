'use client'
import { ScanBarcode, ScanQrCode } from 'lucide-react'
import { useState } from 'react'
import { BarcodeScanner } from '@/components/scanner/BarcodeScanner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

interface ScanInputProps {
  id: string
  name: string
  label: string
  // Accessible name of the scan button.
  scanLabel: string
  value: string
  onChange: (value: string) => void
  qrCodeOnly?: boolean
  warning?: string
  disabled?: boolean
}

export const ScanInput = (props: ScanInputProps) => {
  const {
    id,
    name,
    label,
    scanLabel,
    value,
    onChange,
    qrCodeOnly,
    warning,
    disabled,
  } = props
  const [scanning, setScanning] = useState(false)

  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-1">
        <Input
          id={id}
          name={name}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="Type or scan…"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={warning !== undefined}
          disabled={disabled}
        />
        <Button
          type="button"
          variant={scanning ? 'default' : 'outline'}
          size="icon"
          onClick={() => setScanning(!scanning)}
          disabled={disabled}
          aria-pressed={scanning}
          aria-label={scanLabel}
        >
          {qrCodeOnly ?
            <ScanQrCode />
          : <ScanBarcode />}
        </Button>
      </div>
      {scanning && (
        <BarcodeScanner
          qrCodeOnly={qrCodeOnly}
          onScan={(code) => {
            onChange(code)
            setScanning(false)
          }}
        />
      )}
      {warning !== undefined && (
        <span className="text-xs text-red-400">{warning}</span>
      )}
    </div>
  )
}
