const PREVIEWS = {
  notes: {
    title: 'Study notes',
    description: 'A short example of the explanations and structured learning notes available in Aliver.',
    items: [
      {
        id: 'sample-biology-note',
        title: 'The Cell Membrane: Structure and Selective Transport',
        subject: 'Biology',
        level: 'O-Level',
        kind: 'Study note',
        excerpt: 'The cell membrane forms the boundary between a cell and its surroundings. It consists mainly of a phospholipid bilayer with proteins. The hydrophilic heads face the watery environments, while the hydrophobic tails point inward. This arrangement creates a flexible, selectively permeable barrier.',
        learning_points: [
          'Describe the fluid-mosaic model of the cell membrane.',
          'Explain selective permeability.',
          'Compare diffusion, osmosis and active transport.'
        ]
      }
    ]
  },
  question_bank: {
    title: 'Question practice',
    description: 'Try a sample question format. This preview does not reveal answer keys, explanations or assessment scoring.',
    items: [
      {
        id: 'sample-biology-question',
        title: 'Sample multiple-choice question',
        subject: 'Biology',
        level: 'O-Level',
        kind: 'Question preview',
        question: 'Which feature of the cell membrane is mainly responsible for its selective permeability?',
        options: [
          { label: 'A', text: 'The phospholipid bilayer and its embedded proteins' },
          { label: 'B', text: 'The cellulose layer surrounding the cell' },
          { label: 'C', text: 'The genetic material inside the nucleus' },
          { label: 'D', text: 'The ribosomes attached to the cytoplasm' }
        ]
      }
    ]
  },
  past_papers: {
    title: 'Past-paper practice',
    description: 'See the style of a paper-based practice task without opening or distributing a restricted examination paper.',
    items: [
      {
        id: 'sample-paper-question',
        title: 'Sample structured question',
        subject: 'Biology',
        level: 'O-Level',
        kind: 'Illustrative sample',
        excerpt: 'A student places equal-sized pieces of potato into solutions of different concentrations. Describe how the student could investigate the effect of solution concentration on the mass of the potato pieces. State two variables that should be controlled.',
        note: 'This is an original illustrative question, not an extract from a published examination paper.'
      }
    ]
  }
};

export async function handler(req, res, path) {
  if (req.method !== 'GET' || path !== 'list') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const type = String(req.query?.type || '').trim();
  const preview = PREVIEWS[type];

  if (!preview) {
    return res.status(404).json({ error: 'Preview not found' });
  }

  res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
  return res.status(200).json({
    type,
    title: preview.title,
    description: preview.description,
    items: preview.items
  });
}
