import { useLingui } from '@lingui/react/macro'

interface WelcomeHeroProps {
  children?: React.ReactNode
}

export function WelcomeHero({ children }: WelcomeHeroProps) {
  const { t } = useLingui()
  return (
    <div className="flex-1 flex flex-col items-center justify-center p-spacing-24">
      <div className="max-w-2xl w-full text-center space-y-spacing-24">
        <div className="w-spacing-64 h-spacing-64 bg-surface-accent rounded-full flex items-center justify-center text-text-on-accent font-bold text-type-heading-m mx-auto shadow-btn-shadow">
          C
        </div>
        <h1 className="text-type-heading-m font-bold text-text-primary">
          {t`Welcome to Cofacts.ai`}
        </h1>
        <p className="text-text-secondary">
          {t`Paste the Cofacts link of a suspicious message, and the AI helps you fact-check it and write a reply.`}
        </p>
      </div>

      {children && (
        <div className="max-w-2xl w-full mt-spacing-32">{children}</div>
      )}
    </div>
  )
}
