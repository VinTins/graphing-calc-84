export const errorHelp = {
  'ARCHIVED': 'The item is in the archive.',
  'ARCHIVE FULL': 'The archive has insufficient space.',
  'ARGUMENT': 'Check the number of arguments.',
  'BAD ADDRESS': 'Check the link connection.',
  'BAD GUESS': 'Check the guess and its bounds.',
  'BOUND': 'Check the lower and upper bounds.',
  'BREAK': 'Evaluation was stopped.',
  'DATA TYPE': 'This operation needs a different data type.',
  'DIM MISMATCH': 'Use lists or matrices of matching size.',
  'DIVIDE BY 0': 'The denominator must be nonzero.',
  'DOMAIN': 'An argument is outside the allowed range.',
  'DUPLICATE': 'This name is already in use.',
  'EXPIRED': 'The trial period has ended.',
  'ERROR IN XMIT': 'Check the transfer and the link connection.',
  'ID NOT FOUND': 'The requested calculator ID was unavailable.',
  'ILLEGAL NEST': 'Check the nested functions.',
  'INCREMENT': 'Check the step size and direction.',
  'INVALID': 'Check whether this operation is allowed here.',
  'INVALID DIM': 'Check the size of the list or matrix.',
  'ITERATIONS': 'The calculation reached its iteration limit.',
  'LABEL': 'The program label could not be found.',
  'MEMORY': 'The calculation exceeds available memory.',
  'MODE': 'Check the current MODE settings.',
  'NO SIGN CHNG': 'Check for a sign change inside the bounds.',
  'NONREAL ANS': 'Choose a complex mode for this result.',
  'OVERFLOW': 'The result exceeds the numeric range.',
  'RESERVED': 'The variable is reserved.',
  'SINGULAR MAT': 'This matrix has no inverse.',
  'SINGULARITY': 'Check for an undefined point in the interval.',
  'STAT': 'Check the data used in this calculation.',
  'STAT PLOT': 'Check the lists used in the selected plot.',
  'SYNTAX': 'Check the expression and its arguments.',
  'TOL NOT MET': 'The result did not meet the requested tolerance.',
  'UNDEFINED': 'This item has no assigned value.',
  'UNIT': 'Use compatible measurement units.',
  'VALIDATION': 'Check the value entered.',
  'VARIABLE': 'Check the variable name.',
  'VERSION': 'The item uses an unsupported version.',
  'WINDOW RANGE': 'Check the graph window and steps.',
  'ZOOM': 'Check the chosen zoom bounds.',
} as const

export type ErrorName = keyof typeof errorHelp
export const errorNames = Object.keys(errorHelp) as ErrorName[]

export class CalcError extends Error {
  constructor(readonly code: ErrorName, readonly position: number) {
    super('ERR:' + code)
  }
}
