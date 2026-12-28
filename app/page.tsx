import { PlanProvider } from '@/lib/chatgpt/provider';
import { InterviewerContainer } from '@/components/interviewer-container';

export default function Page() {
  return (
    <PlanProvider>
      <InterviewerContainer />
    </PlanProvider>
  );
}
