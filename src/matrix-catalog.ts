export const matrixNames=['[A]','[B]','[C]','[D]','[E]','[F]','[G]','[H]','[I]','[J]'] as const
export type MatrixName=typeof matrixNames[number]
export const isMatrixName=(value:unknown):value is MatrixName=>(matrixNames as readonly unknown[]).includes(value)
export const matrixTranspose='ᵀ'
export const listToMatrix='List►Matr('
export const matrixToList='Matr►List('
export const matrixCommands=['det(',matrixTranspose,'dim(','Fill(','identity(','randM(','augment(','Matr►List(','List►Matr(',
  'cumSum(','ref(','rref(','rowSwap(','row+(','*row(','*row+('] as const
