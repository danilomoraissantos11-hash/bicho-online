import Link from "next/link";
import { count } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { BANK_TIMES, BANKS, maintain, recentSettledDraws, upcomingDraws } from "@/lib/engine";
import { ANIMALS, GAMES, animalByLastTwoDigits } from "@/lib/animals";
import { formatMultiplier, formatTime } from "@/lib/format";
import { AnimalTable, PayoutTable } from "@/components/AnimalTable";
import AnimalPhoto from "@/components/AnimalPhoto";
import Countdown from "@/components/Countdown";
import { getCurrentUser } from "@/lib/auth";
import {
  ArrowRightIcon,
  BoltIcon,
  CheckIcon,
  ShieldIcon,
  TicketIcon,
  TrophyIcon,
} from "@/components/Icons";

export const dynamic = "force-dynamic";

const STEPS = [
  {
    icon: ShieldIcon,
    title: "Crie sua conta",
    text: "Cadastro com validação de idade e CPF. Somente maiores de 18 anos.",
  },
  {
    icon: BoltIcon,
    title: "Deposite no PIX",
    text: "QR Code e copia-e-cola gerados na hora. O saldo cai em segundos.",
  },
  {
    icon: TicketIcon,
    title: "Monte o bilhete",
    text: "Grupo, dezena, centena ou milhar — na cabeça ou do 1º ao 10º prêmio.",
  },
  {
    icon: TrophyIcon,
    title: "Receba o prêmio",
    text: "Conferência automática contra o resultado. O valor entra no saldo.",
  },
];

const TRUST = [
  "Conferência automática a cada sorteio",
  "Depósito e saque via PIX",
  "Bilhetes salvos na sua conta",
];

export default async function HomePage() {
  await maintain();

  const [user, nextDraw, settled] = await Promise.all([
    getCurrentUser(),
    upcomingDraws(1),
    recentSettledDraws(1),
  ]);
  const [players] = await db.select({ total: count(users.id) }).from(users);

  const next = nextDraw[0];
  const latest = settled[0];

  return (
    <main>
      {/* ── HERO ─────────────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden border-b border-white/[0.06]">
        <div className="grid-lines mask-fade pointer-events-none absolute inset-0" />
        <div className="relative mx-auto grid w-full max-w-7xl gap-14 px-4 pb-16 pt-14 sm:px-6 lg:grid-cols-[1.02fr_0.98fr] lg:items-center lg:pb-24 lg:pt-20">
          <div>
            <span className="eyebrow">Resultados oficiais · {BANKS.length} bancas</span>

            <h1 className="mt-6 text-[2.55rem] font-semibold leading-[1.04] text-bone sm:text-[3.4rem] lg:text-[3.9rem]">
              Aposte no bicho.
              <br />
              O prêmio cai no <span className="text-neon">PIX</span>.
            </h1>

            <p className="mt-6 max-w-lg text-[16.5px] leading-relaxed text-bone/60">
              Escolha o bicho, a modalidade e o valor. O bilhete fica salvo na sua conta e o
              sistema confere tudo sozinho quando o resultado sai — sem conferir na mão.
            </p>

            <div className="mt-9 flex flex-wrap gap-3">
              <Link href={user ? "/apostar" : "/cadastro"} className="btn btn-primary px-6 py-3.5">
                {user ? "Fazer uma aposta" : "Criar conta grátis"}
                <ArrowRightIcon size={17} />
              </Link>
              <Link href="/resultados" className="btn btn-ghost px-6 py-3.5">
                Ver resultados
              </Link>
            </div>

            <ul className="mt-9 flex flex-wrap gap-x-6 gap-y-2.5">
              {TRUST.map((item) => (
                <li key={item} className="flex items-center gap-2 text-[13px] text-bone/50">
                  <CheckIcon size={15} className="text-neon" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          {/* Painel ao vivo */}
          <div className="space-y-4">
            {next ? (
              <div className="card card-gold p-6">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-bone/40">
                    <span className="live-dot h-1.5 w-1.5 rounded-full bg-neon" />
                    Próximo sorteio
                  </span>
                  <span className="text-[12px] text-bone/40">{next.bank}</span>
                </div>

                <div className="mt-5 flex items-end justify-between gap-4">
                  <div>
                    <p className="num text-[2.6rem] font-semibold leading-none text-bone">
                      <Countdown target={next.scheduledAt.toISOString()} />
                    </p>
                    <p className="mt-2 text-[12.5px] text-bone/45">
                      bilhetes aceitos até {formatTime(next.scheduledAt)}
                    </p>
                  </div>
                  <Link href="/apostar" className="btn btn-gold shrink-0 px-5 py-3">
                    Apostar
                  </Link>
                </div>
              </div>
            ) : null}

            {latest ? (
              <div className="card p-6">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-bone/40">
                    Último resultado
                  </span>
                  <span className="text-[12px] text-bone/40">
                    {latest.bank} · {formatTime(latest.scheduledAt)}
                  </span>
                </div>

                <div className="mt-4 divide-y divide-white/[0.05]">
                  {latest.prizes.slice(0, 3).map((prize) => {
                    const animal = animalByLastTwoDigits(prize.number.slice(2));
                    return (
                      <div key={prize.place} className="flex items-center gap-3 py-2.5">
                        <span className="num w-6 text-[11px] font-semibold text-bone/35">
                          {prize.place}º
                        </span>
                        <span className="num text-[19px] font-semibold tracking-[0.08em] text-bone">
                          {prize.number}
                        </span>
                        {animal ? (
                          <span className="ml-auto flex items-center gap-2.5">
                            <span className="text-right">
                              <span className="block text-[13px] font-medium text-bone/80">
                                {animal.name}
                              </span>
                              <span className="num block text-[11px] text-bone/35">
                                grupo {animal.group.toString().padStart(2, "0")}
                              </span>
                            </span>
                            <AnimalPhoto animal={animal} size={36} className="rounded-lg" />
                          </span>
                        ) : null}
                      </div>
                    );
                  })}
                </div>

                <Link
                  href="/resultados"
                  className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-neon transition-opacity hover:opacity-80"
                >
                  Ver os {latest.prizes.length} prêmios
                  <ArrowRightIcon size={15} />
                </Link>
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {/* ── NÚMEROS ──────────────────────────────────────────────────────── */}
      <section className="border-b border-white/[0.06]">
        <div className="mx-auto grid w-full max-w-7xl grid-cols-2 divide-white/[0.06] px-4 sm:px-6 md:grid-cols-4 md:divide-x">
          {[
            { value: "25", label: "bichos e 100 dezenas" },
            { value: "10", label: "prêmios por sorteio" },
            { value: formatMultiplier(4000), label: "milhar na cabeça" },
            { value: `${Object.values(BANK_TIMES).reduce((sum, times) => sum + times.length, 0)}/dia`, label: "extrações oficiais" },
          ].map((item, index) => (
            <div
              key={item.label}
              className={`py-7 ${index < 2 ? "border-b border-white/[0.06] md:border-b-0" : ""} ${
                index === 1 ? "md:pl-8" : index > 1 ? "md:pl-8" : ""
              }`}
            >
              <p className="num text-[1.65rem] font-semibold text-bone">{item.value}</p>
              <p className="mt-1 text-[12.5px] text-bone/45">{item.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── COMO FUNCIONA ────────────────────────────────────────────────── */}
      <section className="mx-auto w-full max-w-7xl px-4 py-20 sm:px-6">
        <div className="max-w-2xl">
          <span className="eyebrow">Como funciona</span>
          <h2 className="mt-5 text-[2rem] font-semibold leading-[1.15] text-bone sm:text-[2.5rem]">
            Do cadastro ao prêmio, sem burocracia
          </h2>
        </div>

        <div className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.05] sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step, index) => {
            const Icon = step.icon;
            return (
              <div key={step.title} className="bg-ink-2 p-7">
                <div className="flex items-center justify-between">
                  <span className="grid h-10 w-10 place-items-center rounded-xl border border-white/[0.08] bg-white/[0.03] text-neon">
                    <Icon size={19} />
                  </span>
                  <span className="num text-[11px] font-semibold text-bone/25">
                    0{index + 1}
                  </span>
                </div>
                <h3 className="mt-5 text-[16.5px] font-semibold text-bone">{step.title}</h3>
                <p className="mt-2 text-[13.5px] leading-relaxed text-bone/50">{step.text}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* ── BICHOS (faixa) ──────────────────────────────────────────────── */}
      <section className="overflow-hidden border-y border-white/[0.06] bg-ink-2/60 py-4">
        <div className="ticker items-center text-[12.5px] font-medium text-bone/35">
          {[...ANIMALS, ...ANIMALS].map((animal, index) => (
            <span key={`${animal.group}-${index}`} className="flex items-center gap-2">
              <AnimalPhoto animal={animal} size={22} className="rounded-md" />
              {animal.name}
              <span className="num text-[11px] text-bone/20">
                {animal.tens[0]}–{animal.tens[3]}
              </span>
            </span>
          ))}
        </div>
      </section>

      {/* ── TABELA + CONFERÊNCIA ─────────────────────────────────────────── */}
      <section className="mx-auto w-full max-w-7xl px-4 py-20 sm:px-6">
        <div className="max-w-2xl">
          <span className="eyebrow">Pagamento</span>
          <h2 className="mt-5 text-[2rem] font-semibold leading-[1.15] text-bone sm:text-[2.5rem]">
            Quanto paga cada aposta
          </h2>
          <p className="mt-4 text-[15px] leading-relaxed text-bone/50">
            Cabeça é o 1º prêmio. Você também pode jogar <strong className="text-bone/70">posição
            por posição (1º ao 10º)</strong>: cada posição escolhida é cobrada à parte e paga o
            mesmo multiplicador da cabeça. Mínimo R$ 2,00 por posição.
          </p>
        </div>

        <div className="mt-10 grid gap-6 lg:grid-cols-[1.5fr_1fr]">
          <div className="card overflow-hidden p-0">
            <PayoutTable />
          </div>

          <div className="space-y-6">
            <div className="card p-6">
              <h3 className="text-[15px] font-semibold text-bone">Conferência automática</h3>
              <p className="mt-3 text-[13.5px] leading-relaxed text-bone/50">
                Cada extração traz de 5 a 10 milhares de 0000 a 9999, com resultado oficial das bancas. Quando o resultado sai, o sistema
                compara todas as suas apostas e credita o prêmio no saldo — sem você fazer nada.
              </p>
              <dl className="mt-5 space-y-3 border-t border-white/[0.06] pt-5">
                {[
                  ["Bicho", "2 últimas casas do prêmio"],
                  ["Dezena", "2 dígitos finais"],
                  ["Centena", "3 dígitos finais"],
                  ["Milhar", "os 4 dígitos, na ordem"],
                ].map(([term, description]) => (
                  <div key={term} className="flex items-baseline justify-between gap-4">
                    <dt className="text-[13px] font-medium text-bone/80">{term}</dt>
                    <dd className="text-right text-[12.5px] text-bone/45">{description}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="card p-6">
              <div className="flex items-baseline gap-2">
                <span className="num text-[2rem] font-semibold text-bone">
                  {players?.total ?? 0}
                </span>
                <span className="text-[13px] text-bone/45">
                  contas criadas · {GAMES.length} modalidades
                </span>
              </div>
              <Link
                href={user ? "/apostar" : "/cadastro"}
                className="btn btn-primary mt-5 w-full"
              >
                {user ? "Ir para as apostas" : "Criar minha conta"}
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ── 25 BICHOS ────────────────────────────────────────────────────── */}
      <section className="mx-auto w-full max-w-7xl px-4 pb-20 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl">
            <span className="eyebrow">Os 25 bichos</span>
            <h2 className="mt-5 text-[2rem] font-semibold leading-[1.15] text-bone sm:text-[2.5rem]">
              Cada bicho, quatro dezenas
            </h2>
          </div>
          <Link
            href="/tabela"
            className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-neon transition-opacity hover:opacity-80"
          >
            Tabela completa
            <ArrowRightIcon size={15} />
          </Link>
        </div>

        <div className="mt-10">
          <AnimalTable />
        </div>
      </section>

      {/* ── CHAMADA FINAL ────────────────────────────────────────────────── */}
      <section className="mx-auto w-full max-w-7xl px-4 pb-8 sm:px-6">
        <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-gradient-to-b from-ink-3 to-ink-2 px-6 py-14 text-center sm:px-12">
          <div className="grid-lines mask-fade pointer-events-none absolute inset-0" />
          <div className="relative mx-auto max-w-xl">
            <h2 className="text-[1.9rem] font-semibold leading-[1.15] text-bone sm:text-[2.35rem]">
              Comece com qualquer valor. O resto é automático.
            </h2>
            <p className="mx-auto mt-4 max-w-md text-[14.5px] leading-relaxed text-bone/50">
              Depósito por PIX, bilhete salvo na conta, conferência no fechamento do sorteio e
              saque para o CPF titular.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link
                href={user ? "/apostar" : "/cadastro"}
                className="btn btn-primary px-7 py-3.5"
              >
                {user ? "Fazer uma aposta" : "Criar conta grátis"}
              </Link>
              <Link href="/entrar" className="btn btn-ghost px-7 py-3.5">
                Já tenho conta
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
