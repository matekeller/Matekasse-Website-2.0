'use client'

import Image from 'next/image'
import { CupSoda } from 'lucide-react'
import { useState } from 'react'
import { cn } from '@/lib/utils'

interface OfferingImageProps {
  src: string | null | undefined
  size: number
  alt: string
  className?: string
}

export const OfferingImage = (props: OfferingImageProps) => {
  const { src, size, alt, className } = props
  const [failedSrc, setFailedSrc] = useState<string>()

  if (!src || src === failedSrc) {
    return (
      <CupSoda
        className={cn('text-muted-foreground', className)}
        width={size}
        height={size}
        role={alt === '' ? undefined : 'img'}
        aria-label={alt === '' ? undefined : alt}
      />
    )
  }

  return (
    <Image
      className={className}
      src={{ src, height: size, width: size }}
      alt={alt}
      onError={() => setFailedSrc(src)}
    />
  )
}
