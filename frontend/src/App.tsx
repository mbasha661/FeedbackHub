import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { PageLoader } from '@/components/layout/PageLoader'
import { PublicShell } from '@/components/layout/PublicShell'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { queryClient } from '@/lib/queryClient'

// The app shell and manage layout are lazy too, so the public form bundle stays free of framer-motion.
const AppShell = lazy(() => import('@/components/layout/AppShell').then((m) => ({ default: m.AppShell })))
const ManageLayout = lazy(() => import('@/components/layout/ManageLayout').then((m) => ({ default: m.ManageLayout })))
const HomePage = lazy(() => import('@/pages/HomePage'))
const BuilderPage = lazy(() => import('@/pages/BuilderPage'))
const PreviewPage = lazy(() => import('@/pages/PreviewPage'))
const ResponsesPage = lazy(() => import('@/pages/ResponsesPage'))
const InsightsPage = lazy(() => import('@/pages/InsightsPage'))
const PublicFormPage = lazy(() => import('@/pages/PublicFormPage'))
const ThanksPage = lazy(() => import('@/pages/ThanksPage'))
const AdminDashboardPage = lazy(() => import('@/pages/AdminDashboardPage'))
const AdminFormsPage = lazy(() => import('@/pages/AdminFormsPage'))
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage'))

function AppRoutes() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<HomePage />} />
          <Route path="manage/:id" element={<ManageLayout />}>
            <Route index element={<BuilderPage />} />
            <Route path="preview" element={<PreviewPage />} />
            <Route path="responses" element={<ResponsesPage />} />
            <Route path="insights" element={<InsightsPage />} />
          </Route>
          <Route path="admin" element={<AdminDashboardPage />} />
          <Route path="admin/forms" element={<AdminFormsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
        <Route element={<PublicShell />}>
          <Route path="f/:slug" element={<PublicFormPage />} />
          <Route path="f/:slug/thanks" element={<ThanksPage />} />
        </Route>
      </Routes>
    </Suspense>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={200}>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
          <Toaster richColors closeButton position="top-right" />
      </TooltipProvider>
    </QueryClientProvider>
  )
}
