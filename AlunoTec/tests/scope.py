"""Confere os limites da alteração contra o projeto original enviado.

Os hashes representam arquivos recebidos, sem incluir dados de alunos.
Esta verificação protege as abas existentes e as dependências de Professores.
Credenciais e banco de execução não são comparados a valores fixos de exemplo.
"""
from hashlib import sha256
from html.parser import HTMLParser
from pathlib import Path
import json

ROOT = Path(__file__).resolve().parents[1]
manifest = json.loads((ROOT / 'tests/preserved-files.json').read_text())


def digest(content):
    return sha256(content).hexdigest()


for name, expected in manifest['files'].items():
    assert digest((ROOT / name).read_bytes()) == expected, f'Arquivo alterado fora do escopo: {name}'
print(f"PASS {len(manifest['files'])} arquivos originais preservados, incluindo o gerenciamento administrativo de Professores e as demais abas.")

# Verifica separadamente as mudanças de Eletivas e as restaurações aprovadas.
for group, label in [
    ('teacherElectivesChanges', 'Eletivas'),
    ('loginViewChanges', 'login restaurado'),
    ('navigationIconChanges', 'símbolo da Matrícula'),
    ('navigationSkeletonChanges', 'skeleton da navegação'),
    ('compactCalendarChanges', 'calendários compactos e cartão da Frequência'),
    ('returnAndChartChanges', 'retornos, filtro de situação e gráficos no PDF'),
    ('frequencyEnrollmentViewChanges', 'posição do retorno e visual da Matrícula'),
    ('dashboardSummaryChanges', 'cartões recuperados no Início'),
    ('enrollmentFormVisualChanges', 'visual dos pop-ups e fichas da Matrícula'),
    ('teacherDraftPoloChanges', 'proteção do formulário de professor e ajustes dos polos'),
    ('indicatorRefinementChanges', 'ícones dos indicadores, cabeçalhos e pesquisa'),
    ('topbarSkeletonChanges', 'skeleton da barra superior'),
    ('sidebarIntroChanges', 'apresentação inicial da lateral e transição da seleção'),
    ('accessibilityChanges', 'painel de acessibilidade e integrações de leitura'),
    ('backendIntakeChanges', 'backend recebido como nova base'),
    ('backendInterfaceChanges', 'integração das telas com o backend'),
    ('roleAndElectiveChanges', 'perfis, vínculo de eletivas e títulos das guias'),
    ('cloudAccountsNoticeChanges', 'sincronização, contas com e-mail e autoria dos avisos'),
    ('startupAndTerminalFixes', 'restauração da entrada, inicialização e perguntas do terminal'),
    ('postgresCentralizationChanges', 'centralização PostgreSQL, migração e configuração'),
    ('administratorEmailCorrectionChanges', 'correção do remetente e login administrativo'),
    ('administratorRegistrationChanges', 'cadastro de administradores e remetente independente'),
    ('founderHierarchyChanges', 'fundadores, administradores por escola e Gmail do AlunoTec'),
    ('loginReloadChanges', 'carregamento da foto e estabilidade do login ao atualizar'),
    ('accessibilityCloseChanges', 'contraste do botão de fechar a acessibilidade'),
    ('navigationReloadChanges', 'estrutura inicial de Frequência e Turmas durante a recarga'),
    ('currentUploadBaseline', 'arquivos da versão atual recebida e preservada'),
    ('windowsBatchStartupChanges', 'correção dos lançadores no Windows e proteção de CRLF'),
    ('institutionLayoutAndTeamChanges', 'instituições, anos escolares, janela e equipe'),
    ('accessDialogsAndSelectDesignChanges', 'janelas de acesso e listas de seleção'),
    ('institutionSizingAndElectiveYearChanges', 'alinhamento de Instituição e seletor de ano das Eletivas'),
    ('accessDialogScrollbarChanges', 'remoção das barras das janelas de Professor e Visitante'),
    ('postgresConnectionRecoveryChanges', 'tratamento de queda PostgreSQL e recuperação da conexão'),
    ('visitorApiRecoveryChanges', 'recuperação da aba Visitante quando a API está desatualizada'),
    ('publicReportsAndClassroomChanges', 'painéis públicos, turma de sala e distribuição das turmas docentes'),
    ('rosterAlignmentChanges', 'colunas de Alunos, selos alinhados e espaço do nome na Frequência'),
    ('generalTeacherAndStudentLayoutChanges', 'painel geral docente, listas e acesso lembrado'),
    ('schoolAccessAndLayoutChanges', 'credenciais protegidas, painéis por perfil, tabelas e relatórios'),
    ('generalReviewChanges', 'revisão de textos, contraste e imagens compartilhadas'),
    ('administratorStartupConflictChanges', 'inicialização com conflitos de e-mail sem substituir contas'),
    ('loginProfilesV2Changes', 'login único, perfis, sessões e permissões por instituição'),
]:
    updates = manifest.get(group, {})
    for name, update in updates.items():
        assert digest((ROOT / name).read_bytes()) == update['sha256'], f'Alteração de {label} não revisada: {name}'
    if updates:
        print(f'PASS {len(updates)} arquivos de {label} conferidos.')

# O antigo estilo docente foi consolidado no componente visual compartilhado.
for name in manifest.get('generalTeacherRemovedFiles', {}):
    assert not (ROOT / name).exists(), f'Estilo antigo reapareceu: {name}'
if manifest.get('generalTeacherRemovedFiles'):
    print('PASS O painel usa o estilo compartilhado, sem o arquivo docente antigo.')

# Duplicatas e o arquivo compacto legado foram retirados de forma explícita.
for name in manifest.get('generalReviewRemovedFiles', {}):
    assert not (ROOT / name).exists(), f'Arquivo removido reapareceu: {name}'
if manifest.get('generalReviewRemovedFiles'):
    print('PASS As duplicatas removidas não voltaram ao pacote.')

css = (ROOT / 'matricula/matricula.css').read_bytes()
base = manifest['enrollmentCSS']
assert digest(css[:base['bytes']]) == base['sha256'], 'O CSS original da Matrícula foi substituído.'
print('PASS O CSS original da Matrícula continua íntegro como base.')

source = (ROOT / 'turmas/script.js').read_text()
section = source[source.index(manifest['csv']['start']):]
section = section[:section.index(manifest['csv']['end'])]
assert digest(section.encode()) == manifest['csv']['sha256'], 'A importação CSV foi modificada.'
print('PASS A importação CSV mantém o comportamento original.')


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parents = []
        self.form_in_dialog = False
        self.close_button = False
        self.fields = set()

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if values.get('id') == 'enrollmentForm':
            self.form_in_dialog = ('dialog', 'enrollmentDialog') in self.parents
        if values.get('id') == 'closeEnrollmentDialog':
            self.close_button = values.get('type') == 'button'
        if values.get('id'):
            self.fields.add(values['id'])
        if tag not in {'input', 'img', 'meta', 'link', 'br', 'hr', 'use', 'path'}:
            self.parents.append((tag, values.get('id')))

    def handle_endtag(self, tag):
        for index in range(len(self.parents) - 1, -1, -1):
            if self.parents[index][0] == tag:
                del self.parents[index:]
                return


page = Page()
page.feed((ROOT / 'matricula/matricula.html').read_text())
assert page.form_in_dialog and page.close_button, 'O formulário deve estar no pop-up da Matrícula.'
assert {'registrationPanel', 'healthPanel', 'enrollmentClassFilter', 'enrollmentStatusFilter'} <= page.fields
print('PASS As duas fichas permanecem no pop-up, com os filtros da lista preservados.')
