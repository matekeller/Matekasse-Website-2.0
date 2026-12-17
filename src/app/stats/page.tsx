'use client'
export const runtime = 'edge'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
} from '@/components/ui/breadcrumb'
import { Separator } from '@/components/ui/separator'
import { SidebarTrigger } from '@/components/ui/sidebar'
import { PageHeader } from '@/components/PageHeader'
import { StatisticsArea } from '@/components/stats/StatisticsArea'
import { useOwnUserInfo } from '@/hooks/data'

export default function Page() {
  const userInfo = useOwnUserInfo()

  return (
    <>
      <PageHeader>
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="mr-2" />
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbPage>Statistics</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      </PageHeader>

      <div className="flex flex-1 flex-col gap-4 p-4">
        <StatisticsArea
          scope="own"
          balance={{
            label: 'Balance',
            cents: userInfo === undefined ? undefined : -userInfo.balance,
          }}
        />
      </div>
    </>
  )
}
