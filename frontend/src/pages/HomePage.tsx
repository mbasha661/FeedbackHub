import { BrainCircuit, QrCode, ShieldCheck } from 'lucide-react'
import { PageWrapper } from '@/components/layout/PageWrapper'
import { CreateFormDialog } from '@/components/home/CreateFormDialog'
import { MyFormsList } from '@/components/home/MyFormsList'

const FEATURES = [
  { icon: QrCode, title: 'Share with a QR code', text: 'Print it on tables, receipts or posters. Customers answer in seconds.' },
  { icon: BrainCircuit, title: 'AI-scored insights', text: 'Every comment is scored positive, neutral or negative, with common themes.' },
  { icon: ShieldCheck, title: 'No accounts needed', text: 'A secret manage link is your key. Nobody has to sign up.' },
] as const

export default function HomePage() {
  return (
    <PageWrapper className="space-y-14">
      <section
        aria-labelledby="hero-heading"
        className="relative overflow-hidden rounded-3xl border bg-gradient-to-br from-accent via-background to-background px-6 py-12 sm:px-10 sm:py-16"
      >
        <div className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-primary/15 blur-3xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-32 left-1/3 size-72 rounded-full bg-chart-4/15 blur-3xl" aria-hidden="true" />
        <div className="relative max-w-2xl space-y-6">
          <p className="inline-flex items-center gap-2 rounded-full border bg-background/70 px-3 py-1 text-xs font-medium text-muted-foreground">
            <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
            Customer feedback for restaurants, shops and service teams
          </p>
          <h1 id="hero-heading" className="text-3xl font-semibold tracking-tight text-balance sm:text-5xl">
            Collect customer feedback with a QR code.{' '}
            <span className="bg-gradient-to-r from-primary to-chart-2 bg-clip-text text-transparent">
              Get AI-scored insights.
            </span>
          </h1>
          <p className="max-w-xl text-base text-muted-foreground sm:text-lg">
            Build a form from a template, publish it, and watch ratings, comments and sentiment roll in.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <CreateFormDialog />
            <span className="text-sm text-muted-foreground">Free, no sign-up.</span>
          </div>
        </div>
        <ul className="relative mt-10 grid gap-4 sm:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-3 rounded-xl border bg-background/70 p-4 backdrop-blur">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <span className="space-y-0.5">
                <span className="block text-sm font-semibold">{title}</span>
                <span className="block text-sm text-muted-foreground">{text}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <MyFormsList />
    </PageWrapper>
  )
}
