import { Category, PaymentMethod, Transaction, TransactionType } from '../types/finance';
import { getCurrentMonthStr } from './format';

export interface ParsedNubankItem {
  id: string;
  external_id: string;
  date: string; // YYYY-MM-DD
  rawDescription: string;
  cleanDescription: string;
  merchant: string;
  amount: number; // always positive
  type: TransactionType;
  payment_method: PaymentMethod;
  category_id: string;
  is_recurring: boolean;
  isInvoicePayment: boolean;
  isRdbMovement: boolean;
  rdbDirection?: 'deposit' | 'withdraw';
  installmentCurrent?: number;
  installmentTotal?: number;
  isDuplicate: boolean;
  selected: boolean;
  sourceKind: 'nuconta' | 'nucard';
}

export interface NubankParseResult {
  items: ParsedNubankItem[];
  detectedFormat: 'nuconta_csv' | 'nucard_csv' | 'ofx' | 'text_or_pdf' | 'unknown';
  detectedMonth: string;
  summary: {
    totalIncomes: number;
    totalRegularExpenses: number;
    totalCardPurchases: number;
    totalInvoicePayments: number;
    totalRdbDeposited: number;
    totalRdbWithdrawn: number;
  };
}

export interface NubankInsights {
  totalOutflows: number;
  totalInflows: number;
  byMethod: Array<{
    method: PaymentMethod;
    label: string;
    total: number;
    count: number;
    percentage: number;
    color: string;
  }>;
  topMerchants: Array<{
    name: string;
    total: number;
    count: number;
    percentage: number;
    method: PaymentMethod;
  }>;
  smallExpenses: {
    count: number;
    total: number;
    average: number;
    percentageOfTotal: number;
    topExamples: string[];
  };
  installments: {
    activeCount: number;
    nextMonthCommitted: number;
    remainingTotalFuture: number;
    items: Array<{
      description: string;
      monthlyAmount: number;
      current: number;
      total: number;
      remainingMonths: number;
    }>;
  };
  subscriptions: Array<{
    name: string;
    amount: number;
    date: string;
  }>;
  smartTips: Array<{
    title: string;
    description: string;
    tone: 'emerald' | 'amber' | 'rose' | 'violet' | 'blue';
  }>;
}

const PT_MONTHS_MAP: Record<string, string> = {
  JAN: '01',
  FEV: '02',
  MAR: '03',
  ABR: '04',
  MAI: '05',
  JUN: '06',
  JUL: '07',
  AGO: '08',
  SET: '09',
  OUT: '10',
  NOV: '11',
  DEZ: '12',
};

function toTitleCase(str: string): string {
  return str
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      if (['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'no', 'na'].includes(word)) {
        return word;
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

export function detectInstallment(text: string): {
  current: number;
  total: number;
} | null {
  const match =
    text.match(/(?:parcela\s*)?(\d{1,2})\s*\/\s*(\d{1,2})\b/i) ||
    text.match(/\bparc\s*(\d{1,2})\s*de\s*(\d{1,2})\b/i);
  if (!match) return null;
  const current = parseInt(match[1], 10);
  const total = parseInt(match[2], 10);
  if (
    current >= 1 &&
    total >= 2 &&
    total <= 48 &&
    current <= total
  ) {
    return { current, total };
  }
  return null;
}

const SUBSCRIPTION_KEYWORDS = [
  'netflix',
  'spotify',
  'amazon prime',
  'prime video',
  'disney',
  'hbo',
  'max.com',
  'youtube',
  'google one',
  'icloud',
  'apple.com/bill',
  'chatgpt',
  'openai',
  'canva',
  'globoplay',
  'meli+',
  'mercadolivre nivel',
  'claro',
  'vivo',
  'tim ',
  'oi ',
  'internet',
  'fibra',
  'smartfit',
  'smart fit',
  'gympass',
  'wellhub',
  'seguro',
];

export function isLikelySubscription(description: string): boolean {
  const lower = description.toLowerCase();
  return SUBSCRIPTION_KEYWORDS.some((kw) => lower.includes(kw));
}

export function guessCategoryId(
  description: string,
  nubankCategoryHint: string,
  type: TransactionType,
  categories: Category[]
): string {
  const text = `${description} ${nubankCategoryHint}`.toLowerCase();

  if (type === 'income') {
    if (
      text.includes('salario') ||
      text.includes('salário') ||
      text.includes('pagamento') ||
      text.includes('folha') ||
      text.includes('adiantamento')
    ) {
      return (
        categories.find((c) => c.id === 'cat-salario')?.id ||
        categories.find((c) => c.type === 'income')?.id ||
        'cat-salario'
      );
    }
    if (text.includes('rdb') || text.includes('ajuste') || text.includes('resgate')) {
      return (
        categories.find((c) => c.id === 'cat-ajuste')?.id ||
        categories.find((c) => c.type === 'income')?.id ||
        'cat-extra'
      );
    }
    return (
      categories.find((c) => c.id === 'cat-extra')?.id ||
      categories.find((c) => c.type === 'income')?.id ||
      'cat-extra'
    );
  }

  // Expense matching
  if (
    text.includes('supermercado') ||
    text.includes('mercado') ||
    text.includes('atacad') ||
    text.includes('assai') ||
    text.includes('assaí') ||
    text.includes('carrefour') ||
    text.includes('pao de acucar') ||
    text.includes('hortifruti') ||
    text.includes('acougue') ||
    text.includes('açougue') ||
    text.includes('padaria') ||
    text.includes('panificadora') ||
    text.includes('bretas') ||
    text.includes('tatico') ||
    text.includes('barao')
  ) {
    return (
      categories.find((c) => c.id === 'cat-mercado')?.id ||
      categories.find((c) => c.type === 'expense')?.id ||
      'cat-mercado'
    );
  }

  if (
    text.includes('uber') ||
    text.includes('99app') ||
    text.includes('99*') ||
    text.includes('99 pop') ||
    text.includes('posto') ||
    text.includes('combust') ||
    text.includes('gasolina') ||
    text.includes('etanol') ||
    text.includes('ipiranga') ||
    text.includes('shell') ||
    text.includes('petrobras') ||
    text.includes('estacionamento') ||
    text.includes('sem parar') ||
    text.includes('veloe') ||
    text.includes('transporte') ||
    text.includes('onibus') ||
    text.includes('pedagio')
  ) {
    return (
      categories.find((c) => c.id === 'cat-transporte')?.id ||
      categories.find((c) => c.type === 'expense')?.id ||
      'cat-transporte'
    );
  }

  if (
    text.includes('ifood') ||
    text.includes('ifd*') ||
    text.includes('restaurante') ||
    text.includes('lanchonete') ||
    text.includes('burger') ||
    text.includes('mcdonalds') ||
    text.includes('bk ') ||
    text.includes('pizza') ||
    text.includes('sushi') ||
    text.includes('bar ') ||
    text.includes('churrasc') ||
    text.includes('cafe') ||
    text.includes('café') ||
    text.includes('sorvet') ||
    text.includes('acai') ||
    text.includes('açaí') ||
    text.includes('cinema') ||
    text.includes('ingresso') ||
    text.includes('lazer')
  ) {
    return (
      categories.find((c) => c.id === 'cat-lazer')?.id ||
      categories.find((c) => c.type === 'expense')?.id ||
      'cat-lazer'
    );
  }

  if (
    text.includes('farmacia') ||
    text.includes('farmácia') ||
    text.includes('drogasil') ||
    text.includes('droga raia') ||
    text.includes('drogaria') ||
    text.includes('pacheco') ||
    text.includes('paguemenos') ||
    text.includes('pague menos') ||
    text.includes('hospital') ||
    text.includes('clinica') ||
    text.includes('clínica') ||
    text.includes('medico') ||
    text.includes('médico') ||
    text.includes('exame') ||
    text.includes('unimed') ||
    text.includes('hapvida') ||
    text.includes('odonto') ||
    text.includes('saude') ||
    text.includes('saúde')
  ) {
    return (
      categories.find((c) => c.id === 'cat-saude')?.id ||
      categories.find((c) => c.type === 'expense')?.id ||
      'cat-saude'
    );
  }

  if (
    text.includes('netflix') ||
    text.includes('spotify') ||
    text.includes('prime') ||
    text.includes('disney') ||
    text.includes('youtube') ||
    text.includes('icloud') ||
    text.includes('apple.com') ||
    text.includes('google') ||
    text.includes('claro') ||
    text.includes('vivo') ||
    text.includes('tim') ||
    text.includes('internet') ||
    text.includes('fibra') ||
    text.includes('recarga') ||
    text.includes('serviços') ||
    text.includes('servicos') ||
    text.includes('assinatura')
  ) {
    return (
      categories.find((c) => c.id === 'cat-assinaturas')?.id ||
      categories.find((c) => c.type === 'expense')?.id ||
      'cat-assinaturas'
    );
  }

  if (
    text.includes('aluguel') ||
    text.includes('condominio') ||
    text.includes('condomínio') ||
    text.includes('energia') ||
    text.includes('equatorial') ||
    text.includes('enel') ||
    text.includes('cemig') ||
    text.includes('cpfl') ||
    text.includes('neoenergia') ||
    text.includes('saneago') ||
    text.includes('sabesp') ||
    text.includes('agua') ||
    text.includes('água') ||
    text.includes('iptu') ||
    text.includes('gas') ||
    text.includes('gás') ||
    text.includes('casa') ||
    text.includes('moradia')
  ) {
    return (
      categories.find((c) => c.id === 'cat-moradia')?.id ||
      categories.find((c) => c.type === 'expense')?.id ||
      'cat-moradia'
    );
  }

  return (
    categories.find((c) => c.id === 'cat-outros-gastos')?.id ||
    categories.find((c) => c.type === 'expense')?.id ||
    'cat-outros-gastos'
  );
}

/**
 * Limpa a descrição bruta do extrato da Conta do Nubank (NuConta)
 * e extrai o canal (Pix, Débito, Boleto, RDB, Fatura) e o nome do destinatário/estabelecimento.
 */
export function normalizeNuContaDescription(
  raw: string,
  signedAmount: number
): {
  cleanDescription: string;
  merchant: string;
  payment_method: PaymentMethod;
  isInvoicePayment: boolean;
  isRdbMovement: boolean;
  rdbDirection?: 'deposit' | 'withdraw';
} {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  const lower = trimmed.toLowerCase();

  // 1. Pagamento da própria fatura Nubank
  if (
    lower.includes('pagamento de fatura') ||
    lower.includes('fatura cartao') ||
    lower.includes('fatura cartão')
  ) {
    return {
      cleanDescription: 'Pagamento da Fatura Nubank',
      merchant: 'Fatura Cartão Nubank',
      payment_method: 'invoice_payment',
      isInvoicePayment: true,
      isRdbMovement: false,
    };
  }

  // 2. Aplicações e Resgates RDB / Caixinhas Nubank
  if (
    lower.includes('aplicação rdb') ||
    lower.includes('aplicacao rdb') ||
    lower.includes('dinheiro guardado') ||
    lower.includes('guardar dinheiro')
  ) {
    return {
      cleanDescription: 'Guardado na Caixinha / RDB Nubank',
      merchant: 'Caixinha Nubank (RDB)',
      payment_method: 'rdb',
      isInvoicePayment: false,
      isRdbMovement: true,
      rdbDirection: 'deposit',
    };
  }

  if (
    lower.includes('resgate rdb') ||
    lower.includes('dinheiro resgatado')
  ) {
    return {
      cleanDescription: 'Resgate da Caixinha / RDB Nubank',
      merchant: 'Caixinha Nubank (RDB)',
      payment_method: 'rdb',
      isInvoicePayment: false,
      isRdbMovement: true,
      rdbDirection: 'withdraw',
    };
  }

  // 3. Pix enviado / recebido
  if (lower.includes('pix')) {
    // Ex: "Transferência enviada pelo Pix - NOME DA PESSOA - •••.123.456-•• - BANCO..."
    const parts = trimmed.split(/\s+-\s+/);
    let personOrStore = parts.length >= 2 ? parts[1].trim() : trimmed;
    // Remove CPF/CNPJ mascarado se tiver sobrado
    personOrStore = personOrStore.replace(/[•*]{2,}[\d.-]+[•*]{2,}/g, '').trim();
    const formattedMerchant = personOrStore
      ? toTitleCase(personOrStore)
      : signedAmount < 0
      ? 'Pix Enviado'
      : 'Pix Recebido';

    const prefix = signedAmount < 0 ? 'Pix para' : 'Pix de';
    return {
      cleanDescription: `${prefix} ${formattedMerchant}`,
      merchant: formattedMerchant,
      payment_method: 'pix',
      isInvoicePayment: false,
      isRdbMovement: false,
    };
  }

  // 4. Compra no débito
  if (lower.includes('compra no débito') || lower.includes('compra no debito')) {
    const parts = trimmed.split(/\s+-\s+/);
    const store = parts.length >= 2 ? parts.slice(1).join(' - ').trim() : trimmed;
    const formattedStore = toTitleCase(store);
    return {
      cleanDescription: formattedStore,
      merchant: formattedStore,
      payment_method: 'debit',
      isInvoicePayment: false,
      isRdbMovement: false,
    };
  }

  // 5. Pagamento de boleto
  if (lower.includes('pagamento de boleto') || lower.includes('boleto')) {
    const parts = trimmed.split(/\s+-\s+/);
    const beneficiary =
      parts.length >= 2 ? parts.slice(1).join(' - ').trim() : trimmed;
    const formattedBeneficiary = toTitleCase(beneficiary);
    return {
      cleanDescription: `Boleto — ${formattedBeneficiary}`,
      merchant: formattedBeneficiary,
      payment_method: 'boleto',
      isInvoicePayment: false,
      isRdbMovement: false,
    };
  }

  // 6. Transferências TED/DOC ou outros
  if (lower.includes('transferência') || lower.includes('transferencia')) {
    const parts = trimmed.split(/\s+-\s+/);
    const target = parts.length >= 2 ? toTitleCase(parts[1].trim()) : trimmed;
    return {
      cleanDescription: target,
      merchant: target,
      payment_method: 'transfer',
      isInvoicePayment: false,
      isRdbMovement: false,
    };
  }

  const clean = trimmed.length > 55 ? `${trimmed.slice(0, 52)}...` : trimmed;
  return {
    cleanDescription: clean,
    merchant: toTitleCase(clean.split(' - ')[0] || clean),
    payment_method: signedAmount < 0 ? 'debit' : 'transfer',
    isInvoicePayment: false,
    isRdbMovement: false,
  };
}

/**
 * Limpa o título de compras na Fatura do Cartão Nubank
 */
export function normalizeNuCardTitle(rawTitle: string): {
  cleanDescription: string;
  merchant: string;
  installment?: { current: number; total: number } | null;
} {
  let cleaned = rawTitle
    .trim()
    .replace(/^Ifd\*/i, 'iFood - ')
    .replace(/^Uber\s*\*?\s*Uber\s*\*?\s*Trip/i, 'Uber Trip')
    .replace(/^Uber\s*\*/i, 'Uber ')
    .replace(/^Mp\s*\*/i, 'Mercado Pago - ')
    .replace(/^Pag\s*\*/i, 'PagSeguro - ')
    .replace(/^Dl\s*\*/i, '')
    .replace(/^Ebanx\s*\*/i, '')
    .replace(/\s+/g, ' ');

  const installment = detectInstallment(cleaned);
  // Merchant base sem o sufixo "- Parcela 2/10"
  const merchantBase = cleaned
    .replace(/\s*-?\s*(?:parcela\s*)?\d{1,2}\s*\/\s*\d{1,2}/i, '')
    .trim();

  return {
    cleanDescription: cleaned,
    merchant: toTitleCase(merchantBase || cleaned),
    installment,
  };
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseNubankDate(rawDate: string): string | null {
  const clean = rawDate.trim().replace(/^["']|["']$/g, '');

  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return clean;
  }

  // DD/MM/YYYY
  const dmy = clean.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  }

  // DD/MM/YY
  const dmyShort = clean.match(/^(\d{2})\/(\d{2})\/(\d{2})$/);
  if (dmyShort) {
    return `20${dmyShort[3]}-${dmyShort[2]}-${dmyShort[1]}`;
  }

  // DD/MM (assume ano atual)
  const dm = clean.match(/^(\d{2})\/(\d{2})$/);
  if (dm) {
    const year = getCurrentMonthStr().split('-')[0];
    return `${year}-${dm[2]}-${dm[1]}`;
  }

  // DD MMM YYYY ou DD MMM (ex: "05 NOV 2026" ou "05 NOV")
  const ptMatch = clean
    .toUpperCase()
    .match(/^(\d{1,2})\s+(JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)(?:\s+(\d{4}))?/);
  if (ptMatch) {
    const day = ptMatch[1].padStart(2, '0');
    const month = PT_MONTHS_MAP[ptMatch[2]] || '01';
    const year = ptMatch[3] || getCurrentMonthStr().split('-')[0];
    return `${year}-${month}-${day}`;
  }

  return null;
}

function parseFlexibleNumber(rawVal: string): number {
  let clean = rawVal
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/R\$\s*/gi, '')
    .replace(/\s+/g, '');

  // Se tiver vírgula como separador decimal brasileiro (ex: 1.420,50 ou -45,90)
  if (clean.includes(',') && clean.includes('.')) {
    if (clean.lastIndexOf(',') > clean.lastIndexOf('.')) {
      clean = clean.replace(/\./g, '').replace(',', '.');
    } else {
      clean = clean.replace(/,/g, '');
    }
  } else if (clean.includes(',')) {
    clean = clean.replace(',', '.');
  }

  return parseFloat(clean);
}

function checkDuplicate(
  externalId: string,
  date: string,
  amount: number,
  cleanDescription: string,
  existingTransactions: Transaction[]
): boolean {
  return existingTransactions.some((t) => {
    if (externalId && t.external_id && t.external_id === externalId) {
      return true;
    }
    return (
      t.date === date &&
      Math.abs(t.amount - amount) < 0.01 &&
      t.description.toLowerCase() === cleanDescription.toLowerCase()
    );
  });
}

/**
 * Extrai texto de um arquivo PDF do Nubank diretamente no navegador (suporta FlateDecode)
 */
export async function extractTextFromPdfBuffer(
  buffer: ArrayBuffer
): Promise<string> {
  const bytes = new Uint8Array(buffer);
  const latin1 = new TextDecoder('latin1').decode(bytes);
  const extractedChunks: string[] = [];

  // Procura blocos stream ... endstream e descomprime se possível via DecompressionStream
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;

  while ((match = streamRegex.exec(latin1)) !== null) {
    const rawContent = match[1];
    const chunkBytes = new Uint8Array(rawContent.length);
    for (let i = 0; i < rawContent.length; i++) {
      chunkBytes[i] = rawContent.charCodeAt(i) & 0xff;
    }

    let decodedStream = rawContent;
    if (typeof DecompressionStream !== 'undefined') {
      try {
        const ds = new DecompressionStream('deflate');
        const writer = ds.writable.getWriter();
        writer.write(chunkBytes);
        writer.close();
        const decompressedBuf = await new Response(ds.readable).arrayBuffer();
        decodedStream = new TextDecoder('utf-8', { fatal: false }).decode(
          decompressedBuf
        );
      } catch {
        // stream não era deflate puro ou tinha cabeçalho diferente
      }
    }

    // Extrai strings entre parênteses (...) nos operadores TJ/Tj do PDF
    const textMatches = decodedStream.match(/\(([^()\\]|\\.)*\)/g);
    if (textMatches && textMatches.length > 0) {
      const line = textMatches
        .map((t) =>
          t
            .slice(1, -1)
            .replace(/\\n/g, '\n')
            .replace(/\\r/g, ' ')
            .replace(/\\\(/g, '(')
            .replace(/\\\)/g, ')')
        )
        .join(' ');
      extractedChunks.push(line);
    }
  }

  return extractedChunks.join('\n');
}

/**
 * Motor Principal: Lê qualquer extrato/fatura do Nubank (CSV Conta, CSV Cartão, OFX ou Texto/PDF)
 */
export function parseNubankContent(
  rawText: string,
  categories: Category[],
  existingTransactions: Transaction[]
): NubankParseResult {
  const text = rawText.replace(/^\uFEFF/, '').trim();
  const items: ParsedNubankItem[] = [];
  let detectedFormat: NubankParseResult['detectedFormat'] = 'unknown';

  // 1. Verifica se é arquivo OFX (<OFX> ou <STMTTRN>)
  if (/<STMTTRN>/i.test(text)) {
    detectedFormat = 'ofx';
    const blocks = text.split(/<STMTTRN>/i).slice(1);
    const isCreditCardOfx = /<CREDITCARDMSGSRSV1>/i.test(text);

    blocks.forEach((block, idx) => {
      const dtMatch = block.match(/<DTPOSTED>(\d{8})/i);
      const amtMatch = block.match(/<TRNAMT>([-0-9.,]+)/i);
      const idMatch = block.match(/<FITID>([^\r\n<]+)/i);
      const memoMatch =
        block.match(/<MEMO>([^\r\n<]+)/i) || block.match(/<NAME>([^\r\n<]+)/i);

      if (!dtMatch || !amtMatch) return;
      const dStr = dtMatch[1];
      const date = `${dStr.slice(0, 4)}-${dStr.slice(4, 6)}-${dStr.slice(6, 8)}`;
      const signedVal = parseFlexibleNumber(amtMatch[1]);
      if (isNaN(signedVal) || Math.abs(signedVal) < 0.01) return;

      const rawDesc = (memoMatch ? memoMatch[1] : 'Movimentação Nubank').trim();
      const extId = idMatch
        ? idMatch[1].trim()
        : `nubank-ofx-${date}-${signedVal}-${idx}`;

      if (isCreditCardOfx) {
        // No OFX do cartão Nubank, compras podem vir negativas e pagamentos positivos
        const isPay =
          rawDesc.toLowerCase().includes('pagamento recebido') || signedVal > 0;
        const absAmount = Math.abs(signedVal);
        const norm = normalizeNuCardTitle(rawDesc);
        const type: TransactionType = isPay ? 'income' : 'expense';
        const catId = guessCategoryId(norm.cleanDescription, '', type, categories);
        const isDup = checkDuplicate(
          extId,
          date,
          absAmount,
          norm.cleanDescription,
          existingTransactions
        );

        items.push({
          id: `nb-${Date.now()}-${idx}`,
          external_id: extId,
          date,
          rawDescription: rawDesc,
          cleanDescription: norm.cleanDescription,
          merchant: norm.merchant,
          amount: absAmount,
          type,
          payment_method: isPay ? 'invoice_payment' : 'credit',
          category_id: catId,
          is_recurring: isLikelySubscription(norm.cleanDescription),
          isInvoicePayment: isPay,
          isRdbMovement: false,
          installmentCurrent: norm.installment?.current,
          installmentTotal: norm.installment?.total,
          isDuplicate: isDup,
          selected: !isDup && !isPay,
          sourceKind: 'nucard',
        });
      } else {
        const absAmount = Math.abs(signedVal);
        const norm = normalizeNuContaDescription(rawDesc, signedVal);
        const type: TransactionType = signedVal >= 0 ? 'income' : 'expense';
        const catId = guessCategoryId(
          norm.cleanDescription,
          '',
          type,
          categories
        );
        const isDup = checkDuplicate(
          extId,
          date,
          absAmount,
          norm.cleanDescription,
          existingTransactions
        );

        items.push({
          id: `nb-${Date.now()}-${idx}`,
          external_id: extId,
          date,
          rawDescription: rawDesc,
          cleanDescription: norm.cleanDescription,
          merchant: norm.merchant,
          amount: absAmount,
          type,
          payment_method: norm.payment_method,
          category_id: catId,
          is_recurring: isLikelySubscription(norm.cleanDescription),
          isInvoicePayment: norm.isInvoicePayment,
          isRdbMovement: norm.isRdbMovement,
          rdbDirection: norm.rdbDirection,
          isDuplicate: isDup,
          selected: !isDup && !norm.isRdbMovement,
          sourceKind: 'nuconta',
        });
      }
    });
  } else {
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length > 0) {
      const firstLineLower = lines[0].toLowerCase();
      const delimiter = lines[0].includes(';') ? ';' : ',';

      // 2. Verifica se é CSV da Conta do Nubank (Data,Valor,Identificador,Descrição)
      const isNuContaCsv =
        (firstLineLower.includes('data') &&
          firstLineLower.includes('valor') &&
          (firstLineLower.includes('identificador') ||
            firstLineLower.includes('descri'))) ||
        (lines.length > 1 &&
          /^\d{2}\/\d{2}\/\d{4}[,;][-+]?\d/.test(lines[1]));

      // 3. Verifica se é CSV da Fatura do Cartão Nubank (date,category,title,amount)
      const isNuCardCsv =
        (firstLineLower.includes('date') &&
          firstLineLower.includes('title') &&
          firstLineLower.includes('amount')) ||
        (firstLineLower.includes('data') &&
          firstLineLower.includes('categoria') &&
          firstLineLower.includes('valor')) ||
        (lines.length > 1 &&
          /^\d{4}-\d{2}-\d{2}[,;]/.test(lines[1]) &&
          splitCsvLine(lines[1], delimiter).length >= 3);

      if (isNuContaCsv) {
        detectedFormat = 'nuconta_csv';
        const startIdx =
          firstLineLower.includes('data') || firstLineLower.includes('date')
            ? 1
            : 0;

        for (let i = startIdx; i < lines.length; i++) {
          const cols = splitCsvLine(lines[i], delimiter);
          if (cols.length < 3) continue;

          // Padrão NuConta: Data (0), Valor (1), Identificador (2), Descrição (3+)
          const date = parseNubankDate(cols[0]);
          const signedVal = parseFlexibleNumber(cols[1]);
          if (!date || isNaN(signedVal) || Math.abs(signedVal) < 0.01) continue;

          const hasUuidCol = cols.length >= 4;
          const extId = hasUuidCol
            ? cols[2]
            : `nuconta-${date}-${signedVal}-${i}`;
          const rawDesc = hasUuidCol
            ? cols.slice(3).join(' - ')
            : cols[2] || 'Movimentação Nubank';

          const absAmount = Math.abs(signedVal);
          const norm = normalizeNuContaDescription(rawDesc, signedVal);
          const type: TransactionType = signedVal >= 0 ? 'income' : 'expense';
          const catId = guessCategoryId(
            norm.cleanDescription,
            '',
            type,
            categories
          );
          const isDup = checkDuplicate(
            extId,
            date,
            absAmount,
            norm.cleanDescription,
            existingTransactions
          );

          items.push({
            id: `nb-${Date.now()}-${i}`,
            external_id: extId,
            date,
            rawDescription: rawDesc,
            cleanDescription: norm.cleanDescription,
            merchant: norm.merchant,
            amount: absAmount,
            type,
            payment_method: norm.payment_method,
            category_id: catId,
            is_recurring: isLikelySubscription(norm.cleanDescription),
            isInvoicePayment: norm.isInvoicePayment,
            isRdbMovement: norm.isRdbMovement,
            rdbDirection: norm.rdbDirection,
            isDuplicate: isDup,
            selected: !isDup && !norm.isRdbMovement,
            sourceKind: 'nuconta',
          });
        }
      } else if (isNuCardCsv) {
        detectedFormat = 'nucard_csv';
        const startIdx =
          firstLineLower.includes('date') || firstLineLower.includes('data')
            ? 1
            : 0;

        for (let i = startIdx; i < lines.length; i++) {
          const cols = splitCsvLine(lines[i], delimiter);
          if (cols.length < 3) continue;

          // Padrão Fatura Cartão Nubank: date (0), category (1), title (2), amount (3)
          // (ou date, title, amount se tiver 3 colunas)
          const date = parseNubankDate(cols[0]);
          const catHint = cols.length >= 4 ? cols[1] : '';
          const rawTitle = cols.length >= 4 ? cols[2] : cols[1];
          const rawAmountStr =
            cols.length >= 4 ? cols[3] : cols[cols.length - 1];
          const signedVal = parseFlexibleNumber(rawAmountStr);

          if (!date || isNaN(signedVal) || Math.abs(signedVal) < 0.01) continue;

          // Na fatura de cartão do Nubank: valores positivos são compras, valores negativos são pagamentos recebidos/estornos
          const isPay =
            signedVal < 0 ||
            rawTitle.toLowerCase().includes('pagamento recebido');
          const absAmount = Math.abs(signedVal);
          const norm = normalizeNuCardTitle(rawTitle);
          const type: TransactionType = isPay ? 'income' : 'expense';
          const extId = `nucard-${date}-${norm.cleanDescription}-${absAmount}`;
          const catId = guessCategoryId(
            norm.cleanDescription,
            catHint,
            type,
            categories
          );
          const isDup = checkDuplicate(
            extId,
            date,
            absAmount,
            norm.cleanDescription,
            existingTransactions
          );

          items.push({
            id: `nb-card-${Date.now()}-${i}`,
            external_id: extId,
            date,
            rawDescription: rawTitle,
            cleanDescription: norm.cleanDescription,
            merchant: norm.merchant,
            amount: absAmount,
            type,
            payment_method: isPay ? 'invoice_payment' : 'credit',
            category_id: catId,
            is_recurring: isLikelySubscription(norm.cleanDescription),
            isInvoicePayment: isPay,
            isRdbMovement: false,
            installmentCurrent: norm.installment?.current,
            installmentTotal: norm.installment?.total,
            isDuplicate: isDup,
            selected: !isDup && !isPay,
            sourceKind: 'nucard',
          });
        }
      } else {
        // 4. Parser flexível para Texto Colado do App Nubank / PDF
        detectedFormat = 'text_or_pdf';
        lines.forEach((line, idx) => {
          // Procura data no início ou meio da linha e valor no final
          const dateTokenMatch = line.match(
            /\b(\d{2}\/\d{2}(?:\/\d{2,4})?|\d{4}-\d{2}-\d{2}|\d{1,2}\s+(?:JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)(?:\s+\d{4})?)\b/i
          );
          const amountTokenMatch = line.match(
            /([-+]?\s*(?:R\$\s*)?[-+]?\d{1,3}(?:\.\d{3})*,\d{2}|[-+]?\s*(?:R\$\s*)?[-+]?\d+\.\d{2})\s*$/i
          );

          if (!dateTokenMatch || !amountTokenMatch) return;
          const date = parseNubankDate(dateTokenMatch[1]);
          const signedVal = parseFlexibleNumber(amountTokenMatch[1]);
          if (!date || isNaN(signedVal) || Math.abs(signedVal) < 0.01) return;

          const middleDesc = line
            .replace(dateTokenMatch[0], '')
            .replace(amountTokenMatch[0], '')
            .replace(/^[\s\-–•|]+|[\s\-–•|]+$/g, '')
            .trim();

          if (!middleDesc) return;

          const lowerDesc = middleDesc.toLowerCase();
          const isExplicitIncome =
            signedVal > 0 &&
            (lowerDesc.includes('recebid') ||
              lowerDesc.includes('salário') ||
              lowerDesc.includes('salario') ||
              lowerDesc.includes('depósito') ||
              line.includes('+'));

          const effectiveSigned = isExplicitIncome
            ? Math.abs(signedVal)
            : signedVal < 0
            ? signedVal
            : -Math.abs(signedVal);

          const absAmount = Math.abs(effectiveSigned);
          const norm = normalizeNuContaDescription(middleDesc, effectiveSigned);
          const installment = detectInstallment(middleDesc);
          const type: TransactionType =
            effectiveSigned >= 0 ? 'income' : 'expense';
          const extId = `nutext-${date}-${norm.cleanDescription}-${absAmount}`;
          const catId = guessCategoryId(
            norm.cleanDescription,
            '',
            type,
            categories
          );
          const isDup = checkDuplicate(
            extId,
            date,
            absAmount,
            norm.cleanDescription,
            existingTransactions
          );

          items.push({
            id: `nb-txt-${Date.now()}-${idx}`,
            external_id: extId,
            date,
            rawDescription: middleDesc,
            cleanDescription: norm.cleanDescription,
            merchant: norm.merchant,
            amount: absAmount,
            type,
            payment_method: installment ? 'credit' : norm.payment_method,
            category_id: catId,
            is_recurring: isLikelySubscription(norm.cleanDescription),
            isInvoicePayment: norm.isInvoicePayment,
            isRdbMovement: norm.isRdbMovement,
            rdbDirection: norm.rdbDirection,
            installmentCurrent: installment?.current,
            installmentTotal: installment?.total,
            isDuplicate: isDup,
            selected: !isDup && !norm.isRdbMovement,
            sourceKind: installment ? 'nucard' : 'nuconta',
          });
        });
      }
    }
  }

  // Ordenar por data mais recente primeiro
  items.sort((a, b) => b.date.localeCompare(a.date));

  // Descobre o mês predominante nos itens
  const monthCounts: Record<string, number> = {};
  items.forEach((it) => {
    const m = it.date.slice(0, 7);
    monthCounts[m] = (monthCounts[m] || 0) + 1;
  });
  const detectedMonth =
    Object.entries(monthCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ||
    getCurrentMonthStr();

  const summary = {
    totalIncomes: items
      .filter((i) => i.type === 'income' && !i.isRdbMovement && !i.isInvoicePayment)
      .reduce((acc, i) => acc + i.amount, 0),
    totalRegularExpenses: items
      .filter(
        (i) =>
          i.type === 'expense' &&
          !i.isRdbMovement &&
          !i.isInvoicePayment &&
          i.payment_method !== 'credit'
      )
      .reduce((acc, i) => acc + i.amount, 0),
    totalCardPurchases: items
      .filter(
        (i) =>
          i.type === 'expense' &&
          !i.isInvoicePayment &&
          i.payment_method === 'credit'
      )
      .reduce((acc, i) => acc + i.amount, 0),
    totalInvoicePayments: items
      .filter((i) => i.isInvoicePayment)
      .reduce((acc, i) => acc + i.amount, 0),
    totalRdbDeposited: items
      .filter((i) => i.isRdbMovement && i.rdbDirection === 'deposit')
      .reduce((acc, i) => acc + i.amount, 0),
    totalRdbWithdrawn: items
      .filter((i) => i.isRdbMovement && i.rdbDirection === 'withdraw')
      .reduce((acc, i) => acc + i.amount, 0),
  };

  return {
    items,
    detectedFormat,
    detectedMonth,
    summary,
  };
}

const METHOD_META: Record<
  PaymentMethod,
  { label: string; color: string }
> = {
  pix: { label: 'Pix Enviado', color: '#10b981' },
  credit: { label: 'Cartão Nubank (Crédito)', color: '#820ad1' },
  debit: { label: 'Compra no Débito', color: '#3b82f6' },
  boleto: { label: 'Boletos Pagos', color: '#f59e0b' },
  invoice_payment: { label: 'Pagamento de Fatura', color: '#6366f1' },
  rdb: { label: 'Caixinhas / RDB', color: '#ec4899' },
  transfer: { label: 'Transferências', color: '#64748b' },
  other: { label: 'Outros', color: '#94a3b8' },
};

/**
 * Gera inteligência útil a partir de transações do Nubank (seja do arquivo importado ou do mês atual)
 */
export function computeNubankInsights(
  transactions: Array<{
    description: string;
    amount: number;
    type: TransactionType;
    date: string;
    payment_method?: PaymentMethod | null;
    merchant?: string | null;
  }>
): NubankInsights {
  const expenses = transactions.filter(
    (t) =>
      t.type === 'expense' &&
      t.payment_method !== 'rdb' &&
      t.payment_method !== 'invoice_payment'
  );
  const inflows = transactions.filter(
    (t) =>
      t.type === 'income' &&
      t.payment_method !== 'rdb' &&
      t.payment_method !== 'invoice_payment'
  );

  const totalOutflows = expenses.reduce((acc, t) => acc + t.amount, 0);
  const totalInflows = inflows.reduce((acc, t) => acc + t.amount, 0);

  // 1. Por canal / modalidade Nubank
  const methodGroups: Record<
    PaymentMethod,
    { total: number; count: number }
  > = {
    pix: { total: 0, count: 0 },
    credit: { total: 0, count: 0 },
    debit: { total: 0, count: 0 },
    boleto: { total: 0, count: 0 },
    invoice_payment: { total: 0, count: 0 },
    rdb: { total: 0, count: 0 },
    transfer: { total: 0, count: 0 },
    other: { total: 0, count: 0 },
  };

  expenses.forEach((tx) => {
    let m: PaymentMethod = tx.payment_method || 'other';
    if (m === 'other') {
      const lower = tx.description.toLowerCase();
      if (lower.startsWith('pix ')) m = 'pix';
      else if (lower.startsWith('boleto')) m = 'boleto';
      else if (detectInstallment(tx.description)) m = 'credit';
      else m = 'debit';
    }
    methodGroups[m].total += tx.amount;
    methodGroups[m].count += 1;
  });

  const byMethod = (Object.keys(methodGroups) as PaymentMethod[])
    .filter((m) => methodGroups[m].total > 0)
    .map((m) => ({
      method: m,
      label: METHOD_META[m].label,
      color: METHOD_META[m].color,
      total: methodGroups[m].total,
      count: methodGroups[m].count,
      percentage:
        totalOutflows > 0
          ? Math.round((methodGroups[m].total / totalOutflows) * 100)
          : 0,
    }))
    .sort((a, b) => b.total - a.total);

  // 2. Top Destinatários Pix & Estabelecimentos
  const merchantMap: Record<
    string,
    { total: number; count: number; method: PaymentMethod }
  > = {};

  expenses.forEach((tx) => {
    const rawName =
      tx.merchant ||
      tx.description
        .replace(/^(Pix para|Boleto —|Débito —)\s*/i, '')
        .replace(/\s*-?\s*(?:parcela\s*)?\d{1,2}\s*\/\s*\d{1,2}/i, '')
        .trim();
    const key = rawName || tx.description;
    if (!merchantMap[key]) {
      merchantMap[key] = {
        total: 0,
        count: 0,
        method: tx.payment_method || 'pix',
      };
    }
    merchantMap[key].total += tx.amount;
    merchantMap[key].count += 1;
  });

  const topMerchants = Object.entries(merchantMap)
    .map(([name, info]) => ({
      name,
      total: info.total,
      count: info.count,
      method: info.method,
      percentage:
        totalOutflows > 0 ? Math.round((info.total / totalOutflows) * 100) : 0,
    }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 6);

  // 3. Gastos Formiguinha (<= R$ 50,00)
  const smallList = expenses.filter((t) => t.amount > 0 && t.amount <= 50);
  const smallTotal = smallList.reduce((acc, t) => acc + t.amount, 0);
  const smallExamples = Array.from(
    new Set(smallList.slice(0, 5).map((t) => t.merchant || t.description))
  ).slice(0, 3);

  // 4. Parcelamentos ativos no cartão Nubank
  const installmentItems: NubankInsights['installments']['items'] = [];
  expenses.forEach((tx) => {
    const inst = detectInstallment(tx.description);
    if (inst) {
      const remainingMonths = Math.max(0, inst.total - inst.current);
      installmentItems.push({
        description: tx.description,
        monthlyAmount: tx.amount,
        current: inst.current,
        total: inst.total,
        remainingMonths,
      });
    }
  });

  const nextMonthCommitted = installmentItems
    .filter((i) => i.remainingMonths > 0)
    .reduce((acc, i) => acc + i.monthlyAmount, 0);

  const remainingTotalFuture = installmentItems.reduce(
    (acc, i) => acc + i.monthlyAmount * i.remainingMonths,
    0
  );

  // 5. Assinaturas detectadas
  const subscriptions = expenses
    .filter((tx) => isLikelySubscription(tx.description))
    .map((tx) => ({
      name: tx.merchant || tx.description,
      amount: tx.amount,
      date: tx.date,
    }));

  // 6. Dicas práticas inteligentes baseadas nos dados
  const smartTips: NubankInsights['smartTips'] = [];

  if (smallList.length >= 4 && smallTotal >= 120) {
    smartTips.push({
      title: `Atenção aos "Gastos Formiguinha" (${smallList.length}x ≤ R$ 50)`,
      description: `Você fez ${smallList.length} pequenos gastos até R$ 50 que somaram R$ ${smallTotal.toFixed(
        2
      )} (${Math.round(
        (smallTotal / Math.max(1, totalOutflows)) * 100
      )}% das suas saídas).`,
      tone: 'amber',
    });
  }

  if (nextMonthCommitted > 0) {
    smartTips.push({
      title: `Fatura do próximo mês já começa em R$ ${nextMonthCommitted.toFixed(2)}`,
      description: `Você tem ${
        installmentItems.filter((i) => i.remainingMonths > 0).length
      } compras parceladas no Nubank que continuarão no mês que vem (total restante: R$ ${remainingTotalFuture.toFixed(
        2
      )}).`,
      tone: 'violet',
    });
  }

  if (topMerchants.length > 0 && topMerchants[0].percentage >= 25) {
    smartTips.push({
      title: `Maior concentração: ${topMerchants[0].name} (${topMerchants[0].percentage}%)`,
      description: `Sozinho, "${topMerchants[0].name}" concentrou R$ ${topMerchants[0].total.toFixed(
        2
      )} em ${topMerchants[0].count} movimentação(ões).`,
      tone: 'blue',
    });
  }

  if (totalInflows > 0) {
    const net = totalInflows - totalOutflows;
    if (net > 0) {
      smartTips.push({
        title: `Saldo positivo de R$ ${net.toFixed(2)} no período`,
        description: `Você gastou ${Math.round(
          (totalOutflows / totalInflows) * 100
        )}% das suas entradas do Nubank, sobrando margem para guardar na Caixinha.`,
        tone: 'emerald',
      });
    } else if (net < 0) {
      smartTips.push({
        title: `Saídas superaram as entradas em R$ ${Math.abs(net).toFixed(2)}`,
        description: `Suas saídas no Nubank ultrapassaram as receitas registradas neste recorte.`,
        tone: 'rose',
      });
    }
  }

  return {
    totalOutflows,
    totalInflows,
    byMethod,
    topMerchants,
    smallExpenses: {
      count: smallList.length,
      total: smallTotal,
      average: smallList.length > 0 ? smallTotal / smallList.length : 0,
      percentageOfTotal:
        totalOutflows > 0 ? Math.round((smallTotal / totalOutflows) * 100) : 0,
      topExamples: smallExamples,
    },
    installments: {
      activeCount: installmentItems.length,
      nextMonthCommitted,
      remainingTotalFuture,
      items: installmentItems,
    },
    subscriptions,
    smartTips,
  };
}
