// As duas etapas de projeto moram na mesma tabela (design_projects) e se separam
// pelo campo `kind`: 'elaboracao' é a etapa "Projeto para orçamento" (id 'projeto');
// 'alocacao_pontos' é a etapa "Projeto de Alocação de pontos" (id 'alocacao').
export type ProjectKind = 'elaboracao' | 'alocacao_pontos'
export type ProjectStage = 'projeto' | 'alocacao'

export const PROJECT_TITLE: Record<ProjectKind, string> = {
  elaboracao: 'Projeto para orçamento',
  alocacao_pontos: 'Projeto de Alocação de pontos',
}

export const stageOfKind = (kind: string | null | undefined): ProjectStage => (kind === 'alocacao_pontos' ? 'alocacao' : 'projeto')
export const kindOfStage = (stage: string): ProjectKind => (stage === 'alocacao' ? 'alocacao_pontos' : 'elaboracao')
