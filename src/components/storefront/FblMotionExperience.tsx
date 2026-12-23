'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { ArrowLeft, ChevronDown, Sparkles } from 'lucide-react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import SafeImage from '@/components/product/SafeImage';

type MotionProduct = {
  id: string;
  name: string;
  brand: string | null;
  image: string;
};

type Props = {
  products: MotionProduct[];
};

const stories = [
  {
    number: '01',
    eyebrow: 'THE ART OF BEAUTY',
    title: 'زیبایی، از جزئیاتی شروع می‌شود که دیده می‌شوند.',
    description:
      'دنیای مراقبت و زیبایی را با نگاهی تازه کشف کنید؛ جایی که هر انتخاب، شروع یک تجربه متفاوت است.',
  },
  {
    number: '02',
    eyebrow: 'A THOUGHTFUL SELECTION',
    title: 'برای انتخاب بهتر، کمی عمیق‌تر نگاه کنید.',
    description:
      'تصاویر، مشخصات و جزئیات محصولات را بررسی کنید و با شناخت بیشتر، انتخابی متناسب با سلیقه خود داشته باشید.',
  },
  {
    number: '03',
    eyebrow: 'YOUR BEAUTY MOMENT',
    title: 'لحظه انتخاب شما، از اینجا آغاز می‌شود.',
    description:
      'از میان محصولات فاطمه بیوتی لند، گزینه‌های مورد علاقه‌تان را پیدا کنید و زیبایی را به سبک خودتان انتخاب کنید.',
  },
];

gsap.registerPlugin(ScrollTrigger);

export default function FblMotionExperience({ products }: Props) {
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const root = sectionRef.current;
    if (!root) return;

    const media = gsap.matchMedia();

    media.add(
      '(prefers-reduced-motion: no-preference) and (min-height: 701px)',
      () => {
        const scenes = gsap.utils.toArray<HTMLElement>(
          '[data-motion-scene]',
          root,
        );

        const productVisuals = gsap.utils.toArray<HTMLElement>(
          '[data-motion-product]',
          root,
        );

        const track = root.querySelector<HTMLElement>(
          '[data-motion-track]',
        );

        const orbit = root.querySelector<HTMLElement>(
          '[data-motion-orbit]',
        );

        const halo = root.querySelector<HTMLElement>(
          '[data-motion-halo]',
        );

        const progress = root.querySelector<HTMLElement>(
          '[data-motion-progress]',
        );

        const light = root.querySelector<HTMLElement>(
          '[data-motion-light]',
        );

        if (!track || scenes.length < 2) return;

        gsap.set(scenes, {
          autoAlpha: 0,
          y: 38,
        });

        gsap.set(scenes[0], {
          autoAlpha: 1,
          y: 0,
        });

        if (productVisuals.length > 0) {
          gsap.set(productVisuals, {
            autoAlpha: 0,
            scale: 0.82,
            y: 48,
            rotation: 7,
          });

          gsap.set(productVisuals[0], {
            autoAlpha: 1,
            scale: 1,
            y: 0,
            rotation: -5,
          });
        }

        if (progress) {
          gsap.set(progress, {
            scaleX: 0,
            transformOrigin: 'left center',
          });
        }

        const totalDuration = scenes.length - 1 + 0.14;

        const timeline = gsap.timeline({
          scrollTrigger: {
            trigger: track,
            start: () =>
              window.matchMedia('(max-width: 899px)').matches
                ? 'top top+=72px'
                : 'top top+=84px',
            end: 'bottom bottom',
            scrub: 0.72,
            invalidateOnRefresh: true,
          },
        });

        for (let index = 0; index < scenes.length - 1; index += 1) {
          const transitionAt = index;
          const nextAt = index + 0.14;

          timeline
            .to(
              scenes[index],
              {
                autoAlpha: 0,
                y: -34,
                duration: 0.92,
                ease: 'power2.inOut',
              },
              transitionAt,
            )
            .fromTo(
              scenes[index + 1],
              {
                autoAlpha: 0,
                y: 48,
              },
              {
                autoAlpha: 1,
                y: 0,
                duration: 0.92,
                ease: 'power2.out',
              },
              nextAt,
            );

          if (productVisuals.length > 1) {
            const outgoing = productVisuals[index % productVisuals.length];
            const incoming =
              productVisuals[(index + 1) % productVisuals.length];

            if (outgoing !== incoming) {
              timeline
                .to(
                  outgoing,
                  {
                    autoAlpha: 0,
                    scale: 0.82,
                    y: -46,
                    rotation: 9,
                    duration: 0.92,
                    ease: 'power2.inOut',
                  },
                  transitionAt,
                )
                .fromTo(
                  incoming,
                  {
                    autoAlpha: 0,
                    scale: 0.8,
                    y: 56,
                    rotation: -9,
                  },
                  {
                    autoAlpha: 1,
                    scale: 1,
                    y: 0,
                    rotation: index % 2 === 0 ? 5 : -5,
                    duration: 1,
                    ease: 'power2.out',
                  },
                  nextAt,
                );
            }
          }
        }

        if (orbit) {
          timeline.to(
            orbit,
            {
              rotation: 125,
              scale: 1.08,
              duration: totalDuration,
              ease: 'none',
            },
            0,
          );
        }

        if (halo) {
          timeline.to(
            halo,
            {
              rotation: -65,
              scale: 1.12,
              duration: totalDuration,
              ease: 'none',
            },
            0,
          );
        }

        if (light) {
          timeline.to(
            light,
            {
              yPercent: -18,
              xPercent: 8,
              scale: 1.14,
              duration: totalDuration,
              ease: 'none',
            },
            0,
          );
        }

        if (progress) {
          timeline.to(
            progress,
            {
              scaleX: 1,
              duration: totalDuration,
              ease: 'none',
            },
            0,
          );
        }

        const refreshFrame = window.requestAnimationFrame(() => {
          ScrollTrigger.refresh();
        });

        return () => {
          window.cancelAnimationFrame(refreshFrame);
          timeline.scrollTrigger?.kill();
          timeline.kill();
        };
      },
    );

    return () => media.revert();
  }, []);

  const selectedProducts = products.slice(0, 3);

  return (
    <section
      ref={sectionRef}
      className="fbl-motion-experience fbl-motion-experience--v2"
      aria-label="تجربه تعاملی فاطمه بیوتی لند"
    >
      <div
        className="fbl-motion-experience__track"
        data-motion-track
      >
        <div className="fbl-motion-experience__sticky">
          {/* Visual product stage */}
          <div
            className="fbl-motion-experience__stage"
            aria-label="ویترین محصولات منتخب"
          >
            <div className="fbl-motion-experience__stage-mesh" />
            <div
              className="fbl-motion-experience__stage-halo"
              data-motion-halo
            />
            <div
              className="fbl-motion-experience__stage-orbit"
              data-motion-orbit
            />

            <div
              className="fbl-motion-experience__stage-light"
              data-motion-light
            />

            <div className="fbl-motion-experience__stage-plinth" />

            <div className="fbl-motion-experience__stage-topline">
              <span>FBL</span>
              <span>BEAUTY ATELIER</span>
            </div>

            <div
              className="fbl-motion-experience__product-stack"
              aria-live="off"
            >
              {selectedProducts.length > 0 ? (
                selectedProducts.map((product, index) => (
                  <figure
                    key={product.id}
                    className="fbl-motion-experience__product"
                    data-motion-product
                  >
                    <span className="fbl-motion-experience__product-number">
                      0{index + 1}
                    </span>

                    <div className="fbl-motion-experience__product-image">
                      <SafeImage
                        src={product.image}
                        alt={product.name}
                        width={800}
                        height={800}
                        sizes="(max-width: 899px) 58vw, 35vw"
                      />
                    </div>

                    <figcaption className="fbl-motion-experience__product-caption">
                      <span>{product.brand || 'FBL SELECTED'}</span>
                      <strong>{product.name}</strong>
                    </figcaption>
                  </figure>
                ))
              ) : (
                <div className="fbl-motion-experience__visual-fallback">
                  <Sparkles size={42} strokeWidth={1} />
                  <strong>FBL</strong>
                  <span>BEAUTY & CARE</span>
                </div>
              )}
            </div>

            <div className="fbl-motion-experience__stage-seal">
              <span>CURATED</span>
              <strong>BEAUTY</strong>
              <i>✦</i>
            </div>

            <div className="fbl-motion-experience__stage-bottom">
              <span>FATEMEH BEAUTY LAND</span>
              <span>EST. 2026</span>
            </div>

            <span className="fbl-motion-experience__star fbl-motion-experience__star--one">✦</span>
            <span className="fbl-motion-experience__star fbl-motion-experience__star--two">✧</span>
            <span className="fbl-motion-experience__star fbl-motion-experience__star--three">✦</span>
            <span className="fbl-motion-experience__star fbl-motion-experience__star--four">✧</span>
          </div>

          {/* Editorial story */}
          <div className="fbl-motion-experience__copy">
            <div className="fbl-motion-experience__copy-top">
              <span className="fbl-motion-experience__eyebrow">
                <i />
                FBL / MOTION EXPERIENCE
              </span>

              <span className="fbl-motion-experience__edition">
                THE BEAUTY EDITION · 01
              </span>
            </div>

            <div className="fbl-motion-experience__scenes">
              {stories.map((story) => (
                <article
                  key={story.number}
                  className="fbl-motion-experience__scene"
                  data-motion-scene
                >
                  <span className="fbl-motion-experience__scene-number">
                    {story.number}
                    <i> / 03</i>
                  </span>

                  <span className="fbl-motion-experience__scene-eyebrow">
                    {story.eyebrow}
                  </span>

                  <h2>{story.title}</h2>

                  <p>{story.description}</p>
                </article>
              ))}
            </div>

            <div className="fbl-motion-experience__progress">
              <div className="fbl-motion-experience__progress-track">
                <span data-motion-progress />
              </div>

              <div className="fbl-motion-experience__progress-labels">
                <span>DISCOVER</span>
                <span>EXPLORE</span>
                <span>CHOOSE</span>
              </div>
            </div>

            <div className="fbl-motion-experience__footer">
              <Link
                href="/products"
                className="fbl-motion-experience__cta"
              >
                <span>کشف دنیای محصولات</span>
                <i>
                  <ArrowLeft size={17} aria-hidden="true" />
                </i>
              </Link>

              <span className="fbl-motion-experience__scroll-hint">
                SCROLL TO EXPLORE
                <ChevronDown size={16} aria-hidden="true" />
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}