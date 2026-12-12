import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { OptionsEditor } from '@/components/builder/OptionsEditor'
import { optionsForType, toQuestionInput, validateLabel, validateOptions } from '@/components/builder/questionMeta'

describe('validateOptions', () => {
  it('accepts 2-20 unique, non-empty options', () => {
    expect(validateOptions(['Dine-in', 'Takeaway']).valid).toBe(true)
  })

  it('needs at least 2 and at most 20 options', () => {
    expect(validateOptions(['Only one']).listError).toMatch(/at least 2/)
    const many = Array.from({ length: 21 }, (_, i) => `Option ${i}`)
    expect(validateOptions(many).listError).toMatch(/at most 20/)
  })

  it('flags empty, too long and duplicate (case-insensitive) options', () => {
    const result = validateOptions(['A', '  ', 'a', 'x'.repeat(201)])
    expect(result.valid).toBe(false)
    expect(result.optionErrors).toEqual([null, 'Option cannot be empty', 'Duplicate option', expect.stringMatching(/200/)])
  })
})

describe('question helpers', () => {
  it('validates labels', () => {
    expect(validateLabel('   ')).toBeTruthy()
    expect(validateLabel('x'.repeat(501))).toBeTruthy()
    expect(validateLabel('How was it?')).toBeNull()
  })

  it('clears options for non-choice types and provides defaults for choice types', () => {
    expect(optionsForType('rating', ['A', 'B'])).toEqual([])
    expect(optionsForType('checkboxes', [])).toEqual(['Option 1', 'Option 2'])
    expect(optionsForType('multiple_choice', ['A', 'B', 'C'])).toEqual(['A', 'B', 'C'])
  })

  it('normalises the request body', () => {
    expect(
      toQuestionInput({ type: 'short_text', label: '  Name ', helpText: '  ', required: true, options: ['x'] }),
    ).toEqual({ type: 'short_text', label: 'Name', helpText: null, required: true, options: [] })
  })
})

function Harness({ initial }: { initial: string[] }) {
  const [options, setOptions] = useState(initial)
  return (
    <>
      <OptionsEditor idPrefix="q1" options={options} onChange={setOptions} />
      <output data-testid="value">{JSON.stringify(options)}</output>
    </>
  )
}

describe('OptionsEditor', () => {
  it('shows a duplicate error and lets you add and remove options', async () => {
    const user = userEvent.setup()
    render(<Harness initial={['Yes', 'Yes']} />)

    expect(screen.getAllByText('Duplicate option')).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Add option' }))
    expect(screen.getByTestId('value')).toHaveTextContent('["Yes","Yes",""]')
    expect(screen.getByLabelText('Option 3')).toHaveFocus()
    expect(screen.getByText('Option cannot be empty')).toBeInTheDocument()

    await user.type(screen.getByLabelText('Option 3'), 'Maybe')
    await user.click(screen.getByRole('button', { name: 'Remove option 2' }))
    expect(screen.getByTestId('value')).toHaveTextContent('["Yes","Maybe"]')
    expect(screen.queryByText('Duplicate option')).not.toBeInTheDocument()
  })

  it('does not allow removing below 2 options', () => {
    render(<Harness initial={['A', 'B']} />)
    expect(screen.getByRole('button', { name: 'Remove option 1' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Remove option 2' })).toBeDisabled()
  })

  it('adds an option after the current one on Enter', async () => {
    const user = userEvent.setup()
    render(<Harness initial={['A', 'B']} />)
    await user.type(screen.getByLabelText('Option 1'), '{Enter}')
    expect(screen.getByTestId('value')).toHaveTextContent('["A","","B"]')
    expect(screen.getByLabelText('Option 2')).toHaveFocus()
  })
})
