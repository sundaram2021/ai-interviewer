import { PlanProvider } from '@/lib/chatgpt/provider';
import { InterviewerContainer } from '@/components/interviewer-container';

export const metadata = {
  title: 'AI Voice Interviewer | ChatGPT & Sarvam AI',
  description:
    'A sleek, latency-optimized voice technical interviewer powered by ChatGPT and Sarvam AI.',
};

export default function Page() {
  return (
    <div className="min-h-screen flex flex-col bg-zinc-950 text-zinc-100 font-sans selection:bg-zinc-800">
      <main className="flex flex-1 flex-col items-center justify-center py-4 px-2">
        <PlanProvider>
          <InterviewerContainer />
        </PlanProvider>
      </main>
    </div>
  );
}
