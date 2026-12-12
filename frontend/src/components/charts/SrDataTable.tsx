interface SrDataTableProps {
  caption: string
  columns: string[]
  rows: (string | number)[][]
}

/** Visually hidden data table so screen-reader users get the chart's numbers. */
export function SrDataTable({ caption, columns, rows }: SrDataTableProps) {
  return (
    <table className="sr-only">
      <caption>{caption}</caption>
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column} scope="col">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={String(row[0])}>
            {row.map((cell, index) => (index === 0 ? <th key={index} scope="row">{cell}</th> : <td key={index}>{cell}</td>))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
