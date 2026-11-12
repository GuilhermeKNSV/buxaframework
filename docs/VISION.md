# BuxaFramework --- Vision, Philosophy & Core Principles

Before continuing development, I want to establish a clear understanding
of what BuxaFramework is supposed to be, why it exists, and what I
expect from it.

These are not just development notes or feature requests. This is the
philosophy behind the entire project. Every feature, UI decision,
automation, and customization system should respect these principles.

------------------------------------------------------------------------

# 1. Why BuxaFramework Exists

Me and my friends love tabletop RPGs. We enjoy playing D&D 5e, but we
also love anime, video games, cyberpunk, and many other fictional
universes.

We always wanted to create and play our own TTRPG experiences based on
these themes.

The problem was that we constantly had to modify D&D 5e to make it work.

We would create custom attributes, rules, items, progression systems,
and mechanics, usually writing everything down in Notepad or keeping
track of things manually.

Eventually, that became a problem.

It was difficult to keep track of everything, required too much manual
work, and constantly interrupted immersion during sessions.

**BuxaFramework was born to solve that problem.**

The idea is simple:

BuxaFramework should let people build practically any TTRPG experience
on top of D&D 5e, without needing to develop their own Foundry system or
know how to code.

Want to create an RPG where every level gives you one attribute point,
and every point translates into a dice modifier? You can.

Want a progression system where every level gives you five points, every
ten points grant +1 to your dice rolls, and reaching 100 points grants
an additional die? You can.

Want to run a custom Cyberpunk campaign? A Call of Cthulhu-inspired
campaign? An anime-inspired RPG with completely different progression,
attributes, abilities, and combat mechanics?

You can.

Custom attributes, bars, fields, modifiers, level progression,
proficiencies, items, and other mechanics should be available for people
to create their own rules.

**BuxaFramework isn't supposed to tell people how their RPG should work.
It's supposed to give them the tools to make their RPG work.**

# 2. The Three Pillars of BuxaFramework

Everything in BuxaFramework should revolve around three fundamental
pillars.

## Pillar 1 --- Beautiful, Responsive & Immersive UI

UI is extremely important.

When playing a TTRPG, there are two major ways to experience the game:

-   Through imagination and narration.
-   Through visual representation.

In my vision, visual representation can go one step beyond imagination
in certain areas.

Items are a good example.

Imagine finding an extremely rare weapon after a difficult encounter.
Its rarity shouldn't just be a small colored label next to its name.

Obtaining that weapon should feel like an achievement.

Its visual presentation, rarity effects, animations, colors, and overall
design should communicate its importance.

The player should feel that they obtained something special.

This philosophy applies to the entire framework, not just items.

### UI expectations

-   Every interface should be visually appealing.
-   Interfaces must be responsive and adapt properly to different screen
    sizes.
-   Animations should feel smooth, intentional, and polished.
-   Colors should communicate information and reinforce the visual
    identity.
-   Rarity should have meaningful visual representation.
-   Important interactions should provide appropriate visual feedback.
-   Components should feel cohesive and belong to the same framework.
-   Interfaces should avoid unnecessary clutter and overlapping
    elements.

Remember that people will spend hours looking at these interfaces during
their sessions.

A good interface isn't just decoration. It directly affects the
experience of playing the game.

I don't want interfaces that technically work but look outdated,
generic, or unfinished.

**BuxaFramework should feel like a modern, polished RPG platform, not a
collection of old Foundry windows with custom CSS.**

## Pillar 2 --- Easy to Understand & Customize

BuxaFramework was created for people who want to create their own RPG
systems without knowing how to code.

This is one of its most important purposes.

I have used other Foundry modules and systems that advertise things like
"customize everything however you want."

But in practice, customization often means navigating outdated
interfaces, confusing settings, poorly organized menus, and systems that
are difficult to understand.

That's exactly what I want to avoid.

Customization should be accessible.

A GM should be able to create and configure their RPG without having to
understand JavaScript, inspect source code, or manually edit system
files.

### Customization expectations

-   Creating items should be intuitive.
-   Creating and modifying attributes should be straightforward.
-   Custom bars and fields should be easy to configure.
-   Modifiers and dice interactions should be understandable.
-   Progression and leveling systems should be configurable.
-   Encounter creation should be straightforward.
-   GM tools should be organized and easy to navigate.
-   Players should understand their character sheets without needing
    extensive explanations.

I am not saying every setting needs a massive description explaining
exactly what it does.

Quite the opposite.

**The interface itself should communicate how things work.**

Good organization, visual hierarchy, icons, previews, clear labels, and
sensible defaults should make customization understandable without
requiring pages of documentation.

The goal is to make complex customization feel simple.

A person who has never programmed should be able to create surprisingly
complex RPG mechanics using the available tools.

## Pillar 3 --- Semi-Automation

This is something I learned the hard way.

In an earlier version of BuxaFramework, I tried to automate practically
everything.

The result was terrible.

Our first session using that version was horrible because automation
started taking away parts of the actual RPG experience.

Why narrate an attack if the system handles everything automatically?

Why manually describe what your character does if the framework is
trying to resolve every interaction for you?

I realized that automation isn't always an improvement.

**The goal isn't to automate the RPG. The goal is to automate the
tedious parts of running one.**

That's why BuxaFramework follows a semi-automation philosophy.

### What should be automated?

Things that are repetitive, difficult to track, or unnecessarily
time-consuming.

Examples:

-   Tracking damage reduction.
-   Managing damage over time (DOT).
-   Tracking temporary effects and their durations.
-   Managing combat turns and initiative.
-   Updating custom resource bars.
-   Applying configured passive modifiers.
-   Handling repetitive calculations.
-   Keeping track of conditions and other temporary mechanics.

These are things that can easily become administrative work, especially
for the GM.

### What should remain in the hands of players and GMs?

Things that contribute to the actual RPG experience.

Examples:

-   Narrating attacks.
-   Describing abilities and their effects.
-   Roleplaying interactions.
-   Making decisions about how abilities are used.
-   Describing how characters react to events.
-   Deciding how encounters unfold.

The framework should support these interactions, not replace them.

### A particularly important distinction: Players vs. GM

Automation is especially important on the GM side.

Think about the difference:

A player manages one character.

The GM might be managing an entire encounter with multiple enemies,
NPCs, effects, abilities, and other mechanics simultaneously.

Keeping track of all that manually can become exhausting.

For players, managing certain mechanics can actually be part of the fun.
They have one character to focus on, and tracking their abilities,
resources, and decisions contributes to their experience.

For the GM, the same amount of manual tracking can become a burden.

Therefore, BuxaFramework should prioritize reducing unnecessary GM
workload while preserving meaningful player interactions.

**Automate administrative work, not the storytelling.**

------------------------------------------------------------------------

# 3. How These Principles Should Influence Development

These three pillars should be treated as permanent design principles.

When implementing a new feature or modifying an existing one, consider
the following:

1.  **UI:** Does this feature look and feel like it belongs in a modern,
    polished RPG framework?
2.  **Usability:** Can someone without programming knowledge understand
    and configure it?
3.  **Automation:** Does it automate tedious work without taking away
    meaningful player or GM interactions?

A feature that technically works but violates these principles isn't
necessarily a good implementation.

For example:

-   A powerful customization feature hidden behind confusing settings is
    not good enough.
-   An automated combat system that removes player narration is not good
    enough.
-   A functional item sheet that looks outdated and provides no visual
    feedback is not good enough.

We need to consider both functionality and the experience surrounding
it.

# 4. The Bigger Picture

I don't want BuxaFramework to become just another Foundry VTT module
with a custom character sheet and a bunch of additional features.

I want it to become a framework where a GM can take an idea for an RPG,
configure the mechanics, create the items, define progression, build
encounters, and start playing without having to fight against the
software.

The framework should adapt to the RPG, not force the RPG to adapt to the
framework.

Ultimately, BuxaFramework exists to remove the technical and
administrative barriers between having an idea for an RPG and actually
playing it.

**Build anything. Play anything. Keep the immersion.**

------------------------------------------------------------------------

*These principles should guide future development decisions. They don't
mean every feature needs to be implemented immediately, but they should
influence how every feature is designed and implemented.*

# 5. An Additional Instruction for Development

Don't blindly agree with every implementation idea just because it
matches a requested feature.

Evaluate whether the proposed solution actually respects BuxaFramework's
three pillars.

If an implementation technically works but creates a confusing UI,
unnecessary complexity, excessive automation, or poor user experience,
point that out and propose a better approach.

The goal is not simply to complete tickets. The goal is to build a
coherent product that follows the vision described in this document.
