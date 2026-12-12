/* eslint-disable @typescript-eslint/no-explicit-any */
import { createClient } from '@/lib/supabase/server'
export default async function ClassesPage() {
  const supabase = await createClient()
  const { data: classes } = await supabase
    .from('classes')
    .select('*, students(id)')
    .order('id')

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 pb-4 border-b border-hairline">
        <div>
          <h1 className="register-heading">
            Classes
          </h1>
          <p className="text-muted text-sm mt-1">
            Open a class roster or review its attendance.
          </p>
        </div>
      </div>

      <div className="divide-y divide-hairline border-y border-hairline">
        {((classes || []) as any[]).map((cls: any) => {
          const studentCount = Array.isArray(cls.students) ? cls.students.length : 0
          return (
            <div key={cls.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-md bg-info-light text-primary flex items-center justify-center text-base font-medium">
                  {cls.id}
                </div>
                <div>
                  <h3 className="text-base font-semibold text-ink">{cls.class_name}</h3>
                  <p className="text-xs text-muted font-mono">
                    {studentCount === 1 ? '1 student' : `${studentCount} students`}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={`/dashboard/admin/students?class=${cls.id}`}
                  className="btn btn-secondary btn-sm flex-1 text-xs"
                >
                  View students
                </a>
                <a
                  href={`/dashboard/admin/attendance?class=${cls.id}`}
                  className="btn btn-secondary btn-sm flex-1 text-xs"
                >
                  View attendance
                </a>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
