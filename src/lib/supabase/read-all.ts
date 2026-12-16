type PageResult<T> = PromiseLike<{ data: T[] | null; error: {message: string} | null }>
type OrderedPage<T> = PageResult<T> & { gt(column: 'id', cursor: number | string): PageResult<T> }

// Reading by the last returned ID also works when the API caps responses
// below the requested page size, or rows are deleted between reads.
export async function readAll<T extends {id: number | string}>(query: () => OrderedPage<T>) {
  const rows: T[] = []
  let cursor: number | string | undefined
  while (true) {
    const page = query()
    const {data, error} = await (cursor === undefined ? page : page.gt('id', cursor))
    if (error) throw new Error(error.message)
    if (!data?.length) return rows
    rows.push(...data)
    cursor = data[data.length - 1].id
  }
}
