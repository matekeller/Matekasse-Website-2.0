'use client'
export const runtime = 'edge'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo } from 'react'
import { DBUser } from '@/app/db/db'
import { formatCents } from '@/components/admin/actions/shared'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { Separator } from '@/components/ui/separator'
import { SidebarTrigger } from '@/components/ui/sidebar'
import { PageHeader } from '@/components/PageHeader'
import {
  BalanceSummary,
  StatisticsArea,
} from '@/components/stats/StatisticsArea'
import { useOwnUserInfo, useUsers } from '@/hooks/data'

export default function Page() {
  const isAdmin = useOwnUserInfo()?.isAdmin
  const router = useRouter()

  useEffect(() => {
    if (isAdmin === false) router.replace('/')
  }, [isAdmin, router])

  return (
    <>
      <PageHeader>
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="mr-2" />
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem className="hidden md:block">Admin</BreadcrumbItem>
            <BreadcrumbSeparator className="hidden md:block" />
            <BreadcrumbItem>
              <BreadcrumbPage>Statistics</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      </PageHeader>

      <div className="flex flex-1 flex-col gap-4 p-4">
        {isAdmin === true && <AdminStatisticsArea />}
      </div>
    </>
  )
}

const summarizeBalances = (users: DBUser[] | undefined): BalanceSummary => {
  if (users === undefined) return { label: 'User balances' }

  const credit = users.reduce(
    (sum, user) => sum + Math.max(-user.balance, 0),
    0,
  )
  const debt = users.reduce((sum, user) => sum + Math.max(user.balance, 0), 0)

  return {
    label: 'User balances',
    cents: credit - debt,
    detail: `${formatCents(credit)} credit · ${formatCents(debt)} debt`,
  }
}

const AdminStatisticsArea = () => {
  const { users } = useUsers()
  const balance = useMemo(() => summarizeBalances(users), [users])

  return <StatisticsArea scope="all" balance={balance} />
}
