const {
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  escapeMarkdown
} = require('discord.js');

const {
  createPanel,
  addSection,
  panelPayload
} = require('./components');

function createImagePanel({
  title,
  description,
  attachmentName,
  footer,
  rows = []
}) {
  const container = createPanel(title, description);

  if (attachmentName) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL(`attachment://${attachmentName}`)
      )
    );
  }

  if (footer) {
    addSection(container, `-# ${footer}`);
  }

  for (const row of rows) {
    container.addActionRowComponents(row);
  }

  return panelPayload(container);
}

function embedToPanel(embed, attachmentName = null) {
  const data = embed.toJSON();

  const container = createPanel(
    data.title || 'THE ARCHIVIST',
    data.description || null,
    data.color || 0xFF1493
  );

  for (const field of data.fields || []) {
    addSection(
      container,
      `**${field.name}**\n${field.value}`
    );
  }

  if (attachmentName) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL(`attachment://${attachmentName}`)
      )
    );
  }

  if (data.footer?.text) {
    addSection(container, `-# ${data.footer.text}`);
  }

  return panelPayload(container);
}

module.exports = {
  createImagePanel,
  embedToPanel
};
